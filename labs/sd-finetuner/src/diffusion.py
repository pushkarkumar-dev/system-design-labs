"""A diffusion model in small: noise goes in, a picture comes out.

It is trained with one exercise only. Take a picture, mix it with noise, and
ask the model which noise that was. To draw, start with nothing but noise and
take away what the model says, a little at a time.
"""

from __future__ import annotations

import math

import torch
import torch.nn as nn
import torch.nn.functional as F

from .world import WORDS

TIMES = 1000
WIDTH = 64


def noise_plan(times: int = TIMES) -> torch.Tensor:
    """How much of the picture is left at each time. These are the numbers of Stable Diffusion 1.5."""
    betas = torch.linspace(0.00085 ** 0.5, 0.012 ** 0.5, times) ** 2
    return torch.cumprod(1 - betas, dim=0)


LEFT = noise_plan()


class Denoiser(nn.Module):
    """Gets a noisy picture, the time and a caption. Says which noise is in it."""

    def __init__(self):
        super().__init__()
        # Every word has a fixed code. The text encoder is not trained in this lab.
        self.register_buffer("codes", torch.randn(len(WORDS), 8))
        self.enter = nn.Linear(2 + 8 + 8, WIDTH)
        self.hidden = nn.ModuleList([nn.Linear(WIDTH, WIDTH), nn.Linear(WIDTH, WIDTH)])
        self.leave = nn.Linear(WIDTH, 2)

    def read(self, caption: str) -> torch.Tensor:
        words = caption.split()
        if not words or set(words) - set(WORDS):
            raise ValueError(f"the toy only knows the words {', '.join(WORDS)}")
        return sum(self.codes[WORDS.index(word)] for word in words)

    def forward(self, noisy: torch.Tensor, time: torch.Tensor, caption: torch.Tensor) -> torch.Tensor:
        waves = (time / TIMES)[:, None] * math.pi * torch.tensor([0.5, 1, 2, 4])
        seen = [noisy, waves.sin(), waves.cos(), caption.expand(len(noisy), -1)]
        h = F.silu(self.enter(torch.cat(seen, dim=1)))
        for layer in self.hidden:
            h = h + F.silu(layer(h))
        return self.leave(h)


def add_noise(pictures: torch.Tensor, noise: torch.Tensor, time: torch.Tensor) -> torch.Tensor:
    left = LEFT[time][:, None]
    return left.sqrt() * pictures + (1 - left).sqrt() * noise


@torch.no_grad()
def draw(model, caption: str, count: int, seed: int = 0, steps: int = 25) -> torch.Tensor:
    """DDIM: visits 25 of the 1,000 times, from pure noise to a clean picture."""
    dice = torch.Generator().manual_seed(seed)
    x = torch.randn(count, 2, generator=dice)
    times = torch.linspace(TIMES - 1, 0, steps).round().long()
    code = model.read(caption)
    for i, time in enumerate(times):
        noise = model(x, time.repeat(count), code)
        kept = LEFT[time]
        clean = (x - (1 - kept).sqrt() * noise) / kept.sqrt()
        left = LEFT[times[i + 1]] if i + 1 < steps else torch.tensor(1.0)
        x = left.sqrt() * clean + (1 - left).sqrt() * noise
    return x
