"""GPT-2 as one forward pass, with the KV cache in the open.

The weights and the tokenizer come from Hugging Face. The pass itself is written out,
because the cache is what this lab is about, and in a library it is one argument.

The memory is one tensor of a fixed size, cut into slots. A slot has room for K and V of one
token, in all layers:

    memory[layer, 0 for K and 1 for V, slot, head]

The model does not know who a slot belongs to. Every request brings its own list, and
`request.slots[p]` is the slot of token number p. One long piece or blocks from all over the
memory: here that makes no difference.
"""

from __future__ import annotations

import torch
import torch.nn.functional as F

from .engine import Request, Row


class Gpt2:
    def __init__(self, weights: dict[str, torch.Tensor], heads: int, slots: int = 1024, device: str = "cpu") -> None:
        self.weights = {name: tensor.to(device) for name, tensor in weights.items()}
        self.context, self.width = weights["wpe.weight"].shape
        self.layers = sum(name.endswith("ln_1.weight") for name in weights)
        self.heads = heads
        self.slots = slots
        # One slot more than there are, the bin: see read().
        self.memory = self.weights["wpe.weight"].new_zeros(
            self.layers, 2, slots + 1, heads, self.width // heads
        )

    @property
    def bytes_per_slot(self) -> int:
        """What one token costs, counted on the tensor itself."""
        return self.memory[:, :, 0].numel() * self.memory.element_size()

    @torch.inference_mode()
    def read(self, rows: list[Row]) -> list[int]:
        """One forward pass for all rows together. Returns the next token of each.

        A tensor has no gaps, so short rows are filled up with a token that means nothing. Its
        K and V go into the bin, and nobody looks at them.
        """
        bin = self.slots
        longest = max(len(new) for _, new in rows)
        window = max(request.cached + len(new) for request, new in rows)
        tokens = torch.zeros(len(rows), longest, dtype=torch.long)
        positions = torch.zeros_like(tokens)
        put = torch.full_like(tokens, bin)  # the slots for the new K and V
        look = torch.full((len(rows), window), bin)  # the slots each row looks at
        last = torch.tensor([len(new) - 1 for _, new in rows])

        for i, (request, new) in enumerate(rows):
            start, end = request.cached, request.cached + len(new)
            tokens[i, : len(new)] = torch.tensor(new)
            positions[i, : len(new)] = torch.arange(start, end)
            if request.slots:
                look[i, :end] = torch.tensor(request.slots[:end])
                put[i, : len(new)] = look[i, start:end]

        keep = bool(rows[0].request.slots)  # v0 keeps nothing
        tokens, positions, put, look = (t.to(self.memory.device) for t in (tokens, positions, put, look))
        x = self.forward(tokens, positions, put, look if keep else None)
        logits = x[torch.arange(len(rows)), last] @ self.weights["wte.weight"].T
        return [pick(row, request) for row, (request, _) in zip(logits.cpu(), rows)]

    def forward(self, tokens, positions, put, look):
        """The transformer: (rows, new tokens) go in, (rows, new tokens, width) come out."""
        x = self.weights["wte.weight"][tokens] + self.weights["wpe.weight"][positions]
        window = tokens.shape[1] if look is None else look.shape[1]
        # A token looks at itself and at what stands before it, at nothing else.
        sees = torch.arange(window, device=x.device) <= positions[:, None, :, None]
        for i in range(self.layers):
            qkv = self.linear(f"h.{i}.attn.c_attn", self.norm(f"h.{i}.ln_1", x))
            q, k, v = (t.unflatten(2, (self.heads, -1)) for t in qkv.split(self.width, dim=2))
            if look is not None:
                self.memory[i, 0, put] = k
                self.memory[i, 1, put] = v
                k, v = self.memory[i][:, look]
            y = F.scaled_dot_product_attention(
                q.transpose(1, 2), k.transpose(1, 2), v.transpose(1, 2), attn_mask=sees
            )
            x = x + self.linear(f"h.{i}.attn.c_proj", y.transpose(1, 2).flatten(2))
            h = self.linear(f"h.{i}.mlp.c_fc", self.norm(f"h.{i}.ln_2", x))
            x = x + self.linear(f"h.{i}.mlp.c_proj", F.gelu(h, approximate="tanh"))
        return self.norm("ln_f", x)

    def linear(self, name: str, x: torch.Tensor) -> torch.Tensor:
        return x @ self.weights[f"{name}.weight"] + self.weights[f"{name}.bias"]

    def norm(self, name: str, x: torch.Tensor) -> torch.Tensor:
        return F.layer_norm(x, (self.width,), self.weights[f"{name}.weight"], self.weights[f"{name}.bias"])


def pick(logits: torch.Tensor, request: Request) -> int:
    """The most likely token, or one thrown with the dice of this request."""
    if request.temperature == 0:
        return int(logits.argmax())
    chances = torch.softmax(logits / request.temperature, dim=0).cumsum(0)
    token = torch.searchsorted(chances, request.dice.random(), right=True)
    return min(int(token), len(logits) - 1)


def load(name: str = "gpt2", slots: int = 1024, device: str = "cpu"):
    """The real GPT-2 and its tokenizer. The first time this downloads about 500 MB."""
    from transformers import AutoModelForCausalLM, AutoTokenizer

    net = AutoModelForCausalLM.from_pretrained(name).float()
    weights = {key.removeprefix("transformer."): tensor for key, tensor in net.state_dict().items()}
    # Without the clean-up a longer answer always begins with the shorter one: the server counts on it.
    tokenizer = AutoTokenizer.from_pretrained(name, clean_up_tokenization_spaces=False)
    return Gpt2(weights, net.config.n_head, slots, device), tokenizer
