"""A world so small that a picture is one dot.

A real picture has hundreds of thousands of numbers. Here it has two, so it is
a dot on a map, and you can see all pictures of one kind at once. The dogs of
this world are on the left, six breeds in a ring. The cats are on the right.
Your dog is none of the six. Its five pictures lie close together, in a place
where the model has never seen a dog.
"""

from __future__ import annotations

import math

import torch

WORDS = ("a", "sks", "dog", "cat")
SPREAD = 0.07       # how far apart the pictures of one breed are
NEAR = 0.25         # closer than this to its middle, a dot belongs to a breed


def ring(x: float) -> torch.Tensor:
    """The middles of six breeds."""
    angles = torch.arange(6) * math.pi / 3 + math.pi / 2
    return torch.stack([x + 0.8 * angles.cos(), 0.8 * angles.sin()], dim=1)


DOGS = ring(-1.1)
CATS = ring(1.1)
YOUR_DOG = torch.tensor([-1.1, 0.0])


def your_pictures(seed: int = 5) -> torch.Tensor:
    dice = torch.Generator().manual_seed(seed)
    return YOUR_DOG + 0.05 * torch.randn(5, 2, generator=dice)


def pictures_of(breeds: torch.Tensor, count: int, dice: torch.Generator) -> torch.Tensor:
    which = torch.randint(0, len(breeds), (count,), generator=dice)
    return breeds[which] + SPREAD * torch.randn(count, 2, generator=dice)


# -- how to read the map -----------------------------------------------------

def share_of_yours(dots: torch.Tensor) -> float:
    """How many of the dots show your dog, from 0 to 1."""
    return near(dots, YOUR_DOG).float().mean().item()


def share_known(dots: torch.Tensor, breeds: torch.Tensor) -> float:
    """How many of the dots show one of these breeds, from 0 to 1."""
    return torch.stack([near(dots, breed) for breed in breeds]).any(dim=0).float().mean().item()


def breeds_left(dots: torch.Tensor, breeds: torch.Tensor = DOGS) -> int:
    """How many of the six breeds still turn up, in at least 3 of 100 pictures."""
    return sum(near(dots, breed).float().mean().item() >= 0.03 for breed in breeds)


def near(dots: torch.Tensor, middle: torch.Tensor) -> torch.Tensor:
    return (dots - middle).norm(dim=1) < NEAR
