"""A language model that is small enough to read: two layers, about 25,000 numbers.

It was trained for one task (scripts/train.py): look at a board and answer "row 2 ?"
with the four letters of that row. It knows 34 words. It is a stand-in for a model
like LLaVA, with the same parts: a square of the picture becomes one vector, the
vectors stand in front of the words, and every place may look only at itself and at
the places before it.
"""

from __future__ import annotations

import base64
import json
import math
from pathlib import Path

import torch
from torch import nn

from .pictures import LETTERS, SIDE, SQUARE, SQUARES

WORDS = [*LETTERS, "row", "1", "2", "3", "4", "?", "<end>"]
END = WORDS.index("<end>")
QUESTION = 3                               # "row", a number, "?"
PLACES = SQUARES + QUESTION + SIDE + 1     # picture, question, answer, end
WEIGHTS = Path(__file__).parent.parent / "data" / "weights.json"

# What one layer keeps of the places it has seen: the keys and the values.
KV = list[tuple[torch.Tensor, torch.Tensor]]


class Block(nn.Module):
    def __init__(self, width: int, heads: int) -> None:
        super().__init__()
        self.heads = heads
        self.norm1 = nn.LayerNorm(width)
        self.qkv = nn.Linear(width, 3 * width)
        self.out = nn.Linear(width, width)
        self.norm2 = nn.LayerNorm(width)
        self.mlp = nn.Sequential(nn.Linear(width, 2 * width), nn.ReLU(), nn.Linear(2 * width, width))

    def forward(self, x: torch.Tensor, past=None):
        """x holds only the new places. `past` holds keys and values of the older ones."""
        *batch, n, width = x.shape
        size = width // self.heads
        qkv = self.qkv(self.norm1(x)).reshape(*batch, n, 3, self.heads, size)
        q, k, v = (qkv.select(-3, i).transpose(-3, -2) for i in range(3))
        if past is not None:
            k = torch.cat([past[0], k], dim=-2)
            v = torch.cat([past[1], v], dim=-2)
        total = k.shape[-2]
        later = torch.ones(n, total, dtype=torch.bool, device=x.device).triu(total - n + 1)
        look = (q @ k.transpose(-1, -2) / math.sqrt(size)).masked_fill(later, -torch.inf)
        self.look = look.softmax(-1)
        seen = (self.look @ v).transpose(-3, -2).reshape(*batch, n, width)
        x = x + self.out(seen)
        return x + self.mlp(self.norm2(x)), (k, v)


class Tiny(nn.Module):
    def __init__(self, width: int = 32, layers: int = 2, heads: int = 2) -> None:
        super().__init__()
        self.see = nn.Linear(SQUARE * SQUARE, width)     # one square -> one vector
        self.words = nn.Embedding(len(WORDS), width)     # one word -> one vector
        self.places = nn.Embedding(PLACES, width)        # where the vector stands
        self.blocks = nn.ModuleList(Block(width, heads) for _ in range(layers))
        self.norm = nn.LayerNorm(width)
        nn.init.normal_(self.words.weight, std=0.1)
        nn.init.normal_(self.places.weight, std=0.1)
        self.computed = 0      # places that went through the layers: the work

    def forward(self, x: torch.Tensor, at, past: KV | None = None) -> tuple[torch.Tensor, KV]:
        """Scores of the next word behind every new place, and what to keep for later."""
        x = x + self.places(torch.as_tensor(list(at), device=x.device))
        kept = []
        for layer, block in enumerate(self.blocks):
            x, kv = block(x, None if past is None else past[layer])
            kept.append(kv)
        self.computed += x.shape[-2]
        return self.norm(x) @ self.words.weight.T, kept

    def say(self, words: list[int]) -> torch.Tensor:
        """The vectors of some words."""
        return self.words(torch.tensor(words, dtype=torch.long))


def pack(model: Tiny) -> dict:
    """The weights as short text: 16 bits a number, with one scale for each table."""
    tables = {}
    for name, value in model.state_dict().items():
        scale = float(value.abs().max()) / 32767 or 1.0
        short = (value / scale).round().to(torch.int16).numpy().tobytes()
        tables[name] = {"shape": list(value.shape), "scale": scale,
                        "data": base64.b64encode(short).decode("ascii")}
    return tables


def unpack(tables: dict) -> Tiny:
    model = Tiny()
    state = {}
    for name, table in tables.items():
        short = torch.frombuffer(bytearray(base64.b64decode(table["data"])), dtype=torch.int16)
        state[name] = short.float().reshape(table["shape"]) * table["scale"]
    model.load_state_dict(state)
    model.requires_grad_(False)
    return model.eval()


def load_model(path: Path = WEIGHTS) -> Tiny:
    return unpack(json.loads(path.read_text())["tables"])


def question(row: int) -> list[int]:
    """The words of "row 2 ?"."""
    if not 1 <= row <= SIDE:
        raise ValueError(f"the board has rows 1 to {SIDE}")
    return [WORDS.index("row"), WORDS.index(str(row)), WORDS.index("?")]


def spell(words: list[int]) -> str:
    return "".join(WORDS[w] for w in words)
