"""v1: LoRA. Train two thin strips beside the frozen weights.

The big matrix W of a layer does not move any more. What the training learns is

    B @ A * scaling        B is d_out x rank, A is rank x d_in

and that is added to what W says. For a 768 x 768 matrix and rank 8 these are
12,288 numbers instead of 589,824. A customer is now a small file.

What it still costs: to answer at full speed, the strips are folded into a copy
of W (`merge_lora`). So every customer still fills the memory with a whole model.
"""

from __future__ import annotations

import copy
import hashlib
import math
from dataclasses import asdict, dataclass
from pathlib import Path

import torch
import torch.nn as nn

from .training import Training, train


class LoraLayer(nn.Module):
    """A frozen layer with two strips beside it."""

    def __init__(self, base: nn.Module, rank: int, alpha: float, dice: torch.Generator):
        super().__init__()
        d_in, d_out = shape_of(base)
        # A is random and B is zero. So the model starts out exactly as it was.
        # If both were zero, neither could ever move: each one waits for the other.
        width = 1 / math.sqrt(d_in)
        A = torch.zeros(rank, d_in)
        A.uniform_(-width, width, generator=dice)
        B = torch.zeros(d_out, rank)

        self.base = base
        self.lora_A = nn.Parameter(A.to(base.weight))   # same device, same precision
        self.lora_B = nn.Parameter(B.to(base.weight))
        self.scaling = alpha / rank

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        narrow = x @ self.lora_A.T
        update = narrow @ self.lora_B.T
        return self.base(x) + self.scaling * update


def inject_lora(model, target_modules, rank: int = 4, alpha: float = 8.0, seed: int = 0):
    """Freeze the whole model, then put strips beside the layers with these names."""
    for weight in model.parameters():
        weight.requires_grad = False

    dice = torch.Generator().manual_seed(seed)
    for name in find_layers(model, target_modules):
        layer = model.get_submodule(name)
        replace(model, name, LoraLayer(layer, rank, alpha, dice))
    return model


def find_layers(model, target_modules) -> list[str]:
    """Raises when there is none. Strips that are nowhere would look like a training that does not help."""
    matrices = [name for name, layer in model.named_modules() if is_matrix(layer)]
    found = [name for name in matrices if is_target(name, target_modules)]
    if not found:
        names = sorted({name.split(".")[-1] for name in matrices})
        raise ValueError(f"no layer is called {list(target_modules)}. This model has {names}")
    return found


def is_target(name: str, target_modules) -> bool:
    return any(name == target or name.endswith(f".{target}") for target in target_modules)


def is_transposed(layer: nn.Module) -> bool:
    """GPT-2 has its own layer, Conv1D. It does the same as nn.Linear, but its weight lies on its side."""
    return type(layer).__name__ == "Conv1D"


def is_matrix(layer: nn.Module) -> bool:
    return isinstance(layer, nn.Linear) or is_transposed(layer)


def shape_of(layer: nn.Module) -> tuple[int, int]:
    rows, columns = layer.weight.shape
    return (rows, columns) if is_transposed(layer) else (columns, rows)


def replace(model, name: str, layer: nn.Module) -> None:
    parent, _, child = name.rpartition(".")
    setattr(model.get_submodule(parent), child, layer)


def lora_layers(model) -> dict[str, LoraLayer]:
    return {name: layer for name, layer in model.named_modules() if isinstance(layer, LoraLayer)}


def frozen_layers(model) -> dict[str, nn.Module]:
    """The layers that have strips beside them, without the strips."""
    return {name: layer.base for name, layer in lora_layers(model).items()}


# -- what a training leaves behind -------------------------------------------

@dataclass(frozen=True)
class Adapter:
    """Everything that belongs to one customer."""
    rank: int
    alpha: float
    base_id: str                                        # the base it was trained on
    strips: dict[str, tuple[torch.Tensor, torch.Tensor]]  # layer name -> (A, B)

    def numbers(self) -> int:
        return sum(A.numel() + B.numel() for A, B in self.strips.values())

    def save(self, path: str | Path) -> None:
        torch.save(asdict(self), path)

    @staticmethod
    def load(path: str | Path) -> Adapter:
        # weights_only: a file from outside can hold numbers, but no code.
        return Adapter(**torch.load(path, map_location="cpu", weights_only=True))


def finetune(
    base,
    rows,
    target_modules,
    rank: int = 4,
    alpha: float = 8.0,
    steps: int = 100,
    lr: float = 0.02,
    seed: int = 0,
    **how,
) -> tuple[Adapter, Training]:
    model = inject_lora(same_weights(base), target_modules, rank, alpha, seed)
    run = train(model, rows, steps=steps, lr=lr, seed=seed, **how)
    return take_adapter(model, rank, alpha), run


def take_adapter(model, rank: int, alpha: float) -> Adapter:
    strips = {
        name: (layer.lora_A.detach().clone(), layer.lora_B.detach().clone())
        for name, layer in lora_layers(model).items()
    }
    return Adapter(rank, alpha, base_id(frozen_layers(model)), strips)


def no_strips(frozen: dict[str, nn.Module]) -> Adapter:
    """For somebody who wants the model as it is: strips full of zeros."""
    strips = {}
    for name, layer in frozen.items():
        d_in, d_out = shape_of(layer)
        strips[name] = (torch.zeros(1, d_in), torch.zeros(d_out, 1))
    return Adapter(rank=1, alpha=1.0, base_id=base_id(frozen), strips=strips)


def same_weights(model):
    """The model a second time, but with the same weights in memory and not a copy of them."""
    shared = {id(numbers): numbers for numbers in [*model.parameters(), *model.buffers()]}
    return copy.deepcopy(model, shared)


def base_id(frozen: dict[str, nn.Module]) -> str:
    """A short name for the frozen weights. Other weights have another name."""
    digest = hashlib.sha256()
    for layer in frozen.values():
        numbers = layer.weight.detach().cpu().contiguous().view(-1)
        digest.update(numbers.view(torch.uint8).numpy())
    return digest.hexdigest()[:16]


# -- use an adapter ----------------------------------------------------------

def check_fits(adapter: Adapter, frozen: dict[str, nn.Module], frozen_id: str) -> None:
    """Strips that do not belong to this model must not be used at all, not even some of them."""
    if set(adapter.strips) != set(frozen):
        raise ValueError(f"the strips are for {sorted(adapter.strips)}, the model has {sorted(frozen)}")
    for name, (A, B) in adapter.strips.items():
        d_in, d_out = shape_of(frozen[name])
        if A.shape != (adapter.rank, d_in) or B.shape != (d_out, adapter.rank):
            raise ValueError(f"the strips for {name} have the wrong size")
    if adapter.base_id != frozen_id:
        raise ValueError("these strips were trained on another base model")


def put_on(layers: dict[str, LoraLayer], adapter: Adapter) -> None:
    """Give the LoRA layers of a model the strips of one customer."""
    for name, layer in layers.items():
        A, B = adapter.strips[name]
        layer.lora_A.data = A.to(layer.base.weight)
        layer.lora_B.data = B.to(layer.base.weight)
        layer.scaling = adapter.alpha / adapter.rank


def merge_lora(model):
    """Fold the strips into the weights: W + B @ A * scaling. The model is an ordinary one again."""
    for name, layer in lora_layers(model).items():
        update = layer.lora_B @ layer.lora_A * layer.scaling
        if is_transposed(layer.base):
            update = update.T
        # A new layer. The old W may be in use by other customers.
        merged = copy.deepcopy(layer.base)
        merged.weight.data = layer.base.weight.data + update.data
        replace(model, name, merged)
    return model


def merged(base, adapter: Adapter):
    """A whole model for one customer. It can go into the server of v0."""
    model = inject_lora(same_weights(base), list(adapter.strips))
    frozen = frozen_layers(model)
    check_fits(adapter, frozen, base_id(frozen))
    put_on(lora_layers(model), adapter)
    return merge_lora(model)


# -- sizes -------------------------------------------------------------------

def count_trainable_params(model) -> dict[str, float]:
    trainable = sum(weight.numel() for weight in model.parameters() if weight.requires_grad)
    total = sum(weight.numel() for weight in model.parameters())
    return {
        "trainable": trainable,
        "frozen": total - trainable,
        "total": total,
        "trainable_pct": 100 * trainable / total,
    }


def estimate_adapter_size_bytes(
    n_lora_layers: int,
    rank: int,
    d_in: int,
    d_out: int,
    bytes_per_element: int = 4,
) -> int:
    """The numbers in the file, without the few bytes around them.

    GPT-2, rank 8, one c_attn (768 -> 2,304) in each of the 12 layers:
    12 * 8 * (768 + 2,304) = 294,912 numbers, 1,179,648 bytes in float32.
    """
    return n_lora_layers * rank * (d_in + d_out) * bytes_per_element
