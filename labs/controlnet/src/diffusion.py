"""How noise becomes a picture."""

from __future__ import annotations

from collections.abc import Callable

import torch

from .model import TIMES
from .world import SIZE


def noise_plan(times: int = TIMES) -> torch.Tensor:
    """How much of the picture is left at each time. These are the numbers of Stable Diffusion 1.5."""
    betas = torch.linspace(0.00085 ** 0.5, 0.012 ** 0.5, times) ** 2
    return torch.cumprod(1 - betas, dim=0)


LEFT = noise_plan()


def add_noise(pictures: torch.Tensor, noise: torch.Tensor, time: torch.Tensor) -> torch.Tensor:
    left = LEFT[time][:, None, None, None]
    return left.sqrt() * pictures + (1 - left).sqrt() * noise


def visits(steps: int) -> list[int]:
    """20 steps are not a plan with 20 times. They are 20 of the 1,000 times the model was trained on."""
    return torch.linspace(TIMES - 1, 0, steps).round().long().tolist()


@torch.no_grad()
def draw(guess_noise: Callable, noise: torch.Tensor, steps: int = 20) -> torch.Tensor:
    """DDIM: from pure noise to a clean picture. The same noise always gives the same picture."""
    x = noise
    times = visits(steps)
    for i, time in enumerate(times):
        left = LEFT[time]
        guess = guess_noise(x, torch.full((len(x),), time))
        clean = (x - (1 - left).sqrt() * guess) / left.sqrt()
        clean = clean.clamp(-1, 1)
        guess = (x - left.sqrt() * clean) / (1 - left).sqrt()

        left = LEFT[times[i + 1]] if i + 1 < steps else torch.tensor(1.0)
        x = left.sqrt() * clean + (1 - left).sqrt() * guess
    return x


def pure_noise(count: int, seed: int) -> torch.Tensor:
    dice = torch.Generator().manual_seed(seed)
    return torch.randn(count, 3, SIZE, SIZE, generator=dice)
