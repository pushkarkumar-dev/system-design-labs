"""The training loop. All versions use this one, and so does the base model."""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass

import torch
import torch.nn.functional as F

from .diffusion import TIMES, add_noise


@dataclass(frozen=True)
class Lesson:
    """Pictures that belong to one caption, and how much they count."""
    caption: str
    pictures: torch.Tensor
    weight: float = 1.0


def train(
    model,
    lessons: list[Lesson],
    steps: int = 400,
    lr: float = 1e-3,
    batch: int = 32,
    seed: int = 0,
    fade: bool = False,
    on_step: Callable[[int, float], None] | None = None,
) -> list[float]:
    """Moves whatever weights of the model are allowed to move. Returns the loss of every step."""
    learns = [weight for weight in model.parameters() if weight.requires_grad]
    if not learns:
        raise ValueError("no weight of this model may move")
    optimizer = torch.optim.Adam(learns, lr=lr)
    dice = torch.Generator().manual_seed(seed)
    losses = []
    for step in range(steps):
        if fade:        # smaller and smaller steps make the pictures sharp
            optimizer.param_groups[0]["lr"] = lr * (1 + math.cos(math.pi * step / steps)) / 2
        loss = sum(
            lesson.weight * loss_of(model, lesson, batch, dice)
            for lesson in lessons)
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        losses.append(loss.item())
        if on_step:
            on_step(step + 1, losses[-1])
    return losses


def loss_of(model, lesson, batch, dice) -> torch.Tensor:
    """Mix pictures with noise, and ask the model which noise it was."""
    count = len(lesson.pictures)
    which = torch.randint(0, count, (batch,), generator=dice)
    time = torch.randint(0, TIMES, (batch,), generator=dice)
    noise = torch.randn(batch, 2, generator=dice)
    noisy = add_noise(lesson.pictures[which], noise, time)
    guess = model(noisy, time, model.read(lesson.caption))
    return F.mse_loss(guess, noise)
