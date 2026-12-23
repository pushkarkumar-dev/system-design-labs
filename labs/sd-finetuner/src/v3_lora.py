"""v3: the same lessons, but the model stays frozen.

Beside some of its layers lie two thin strips, A and B, and only they learn
(LoRA). What the training leaves behind is a small file for your dog. Without
the strips the model is exactly what it was, so one model can serve many dogs.
"""

from __future__ import annotations

import copy
import hashlib
import math
from pathlib import Path

import torch
import torch.nn as nn

from .diffusion import draw
from .training import Lesson, train

TARGETS = ("hidden.0", "hidden.1")

# The names of the same thing in the diffusers library: the four layers of an
# attention block. The last one is a list, so its layer is called to_out.0.
SD_TARGETS = ("to_q", "to_k", "to_v", "to_out.0")


class Strips(nn.Module):
    """A frozen layer with two strips beside it."""

    def __init__(self, base: nn.Linear, rank: int, alpha: float, dice: torch.Generator):
        super().__init__()
        # A is random and B is zero. So the first picture is the same as before.
        width = 1 / math.sqrt(base.in_features)
        A = torch.zeros(rank, base.in_features)
        A.uniform_(-width, width, generator=dice)
        B = torch.zeros(base.out_features, rank)

        self.base = base
        self.A = nn.Parameter(A.to(base.weight))
        self.B = nn.Parameter(B.to(base.weight))
        self.scaling = alpha / rank

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        narrow = x @ self.A.T
        update = narrow @ self.B.T
        return self.base(x) + self.scaling * update


def teach(base, pictures, rank: int = 4, alpha: float = 4.0, lr: float = 0.01, **how):
    model = put_strips_on(base, TARGETS, rank, alpha)
    others = draw(base, "a dog", count=200)
    train(model, [
        Lesson("a sks dog", pictures),
        Lesson("a dog", others),
    ], lr=lr, **how)                # the strips are few numbers, so they take bigger steps
    return model


def put_strips_on(base, targets, rank: int = 4, alpha: float = 4.0, seed: int = 0):
    """Freeze the whole model, then put strips beside the layers with these names."""
    model = same_weights(base)
    model.requires_grad_(False)
    dice = torch.Generator().manual_seed(seed)
    for name in find_layers(model, targets):
        layer = model.get_submodule(name)
        replace(model, name, Strips(layer, rank, alpha, dice))
    return model


def same_weights(base):
    """The model a second time, but with the same weights in memory and not a copy of them."""
    shared = {id(numbers): numbers for numbers in [*base.parameters(), *base.buffers()]}
    return copy.deepcopy(base, shared)


def find_layers(model, targets) -> list[str]:
    found = [
        name for name, layer in model.named_modules()
        if isinstance(layer, nn.Linear)
        and any(name == target or name.endswith(f".{target}") for target in targets)
    ]
    if not found:
        raise ValueError(f"no layer is called {list(targets)}")
    return found


def replace(model, name: str, layer: nn.Module) -> None:
    parent, _, child = name.rpartition(".")
    setattr(model.get_submodule(parent), child, layer)


def strips_of(model) -> dict[str, Strips]:
    return {name: layer for name, layer in model.named_modules() if isinstance(layer, Strips)}


def take_off(model):
    """The model as it was before anybody taught it anything."""
    for name, layer in strips_of(model).items():
        replace(model, name, layer.base)
    return model


# -- the file for one dog ----------------------------------------------------

def save(model, path: str | Path) -> None:
    layers = strips_of(model)
    torch.save({
        "base": fingerprint(layers),
        "scaling": {name: layer.scaling for name, layer in layers.items()},
        "A": {n: layer.A.detach() for n, layer in layers.items()},
        "B": {n: layer.B.detach() for n, layer in layers.items()},
    }, path)


def load(base, path: str | Path):
    """The base model with the strips from this file."""
    # weights_only: a file from outside can hold numbers, but no code.
    file = torch.load(path, map_location="cpu", weights_only=True)
    model = put_strips_on(base, list(file["A"]))
    layers = strips_of(model)
    if file["base"] != fingerprint(layers):
        raise ValueError("these strips were trained on another model")
    for name, layer in layers.items():
        layer.A = nn.Parameter(file["A"][name].to(layer.A))
        layer.B = nn.Parameter(file["B"][name].to(layer.B))
        layer.scaling = file["scaling"][name]
    return model


def fingerprint(layers: dict[str, Strips]) -> str:
    """A short name for the frozen weights beside the strips. Other weights have another name."""
    digest = hashlib.sha256()
    for name, layer in layers.items():
        digest.update(name.encode())
        digest.update(layer.base.weight.detach().cpu().contiguous().view(-1).view(torch.uint8).numpy())
    return digest.hexdigest()[:16]


# -- sizes -------------------------------------------------------------------

def count(model) -> tuple[int, int]:
    """Numbers that learn, and all numbers."""
    learn = sum(weight.numel() for weight in model.parameters() if weight.requires_grad)
    return learn, sum(weight.numel() for weight in model.parameters())


def numbers_for_sd15(rank: int) -> int:
    """How many numbers the strips for the real Stable Diffusion 1.5 have.

    Its denoiser has 16 attention blocks in three widths. In each, the picture
    looks at itself and then at the caption, whose words are 768 numbers wide.
    """
    blocks = {320: 5, 640: 5, 1280: 6}
    words = 768
    total = 0
    for width, how_many in blocks.items():
        itself = 4 * (width + width)                            # to_q, to_k, to_v, to_out.0
        caption = 2 * (width + width) + 2 * (words + width)     # to_q and to_out.0, to_k and to_v
        total += how_many * rank * (itself + caption)
    return total
