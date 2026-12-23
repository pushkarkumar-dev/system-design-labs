"""The training loop. All versions use this one.

It moves whatever weights of the model are allowed to move (requires_grad).
In v0 that is every weight, from v1 on it is the two strips.
"""

from __future__ import annotations

import random
from collections.abc import Iterator
from dataclasses import dataclass

import torch
import torch.nn.functional as F

from .dataset import IGNORE, Row, make_batch, words_that_count


@dataclass(frozen=True)
class Training:
    """What a training run did."""
    losses: list[float]
    learned: int            # weights that could move
    kept_by_optimizer: int  # numbers that Adam holds in memory for them


def train(
    model,
    rows: list[Row],
    *,
    steps: int,
    lr: float,
    batch_size: int | None = None,
    accumulate: int = 1,
    pad_id: int = 0,
    seed: int = 0,
) -> Training:
    """`accumulate` batches together make one step, for when a big batch does not fit in memory."""
    learns = [weight for weight in model.parameters() if weight.requires_grad]
    if not learns:
        raise ValueError("no weight of this model may move")
    optimizer = torch.optim.AdamW(learns, lr=lr, weight_decay=0.0)
    batches = endless(rows, batch_size or len(rows), pad_id, seed)

    torch.manual_seed(seed)     # for models with dropout
    model.train()
    losses = []
    for _ in range(steps):
        group = [next(batches) for _ in range(accumulate)]
        # Divide by the words of the whole group. The mean of the means would be
        # wrong: a batch with short answers would count as much as one with long ones.
        words = sum(words_that_count(batch["labels"]) for batch in group)
        loss_of_step = 0.0
        for batch in group:
            loss = summed_loss(model, batch) / words
            loss.backward()
            loss_of_step += loss.item()

        torch.nn.utils.clip_grad_norm_(learns, 1.0)
        optimizer.step()
        optimizer.zero_grad()
        losses.append(loss_of_step)
    model.eval()

    return Training(
        losses=losses,
        learned=sum(weight.numel() for weight in learns),
        kept_by_optimizer=numbers_kept(optimizer),
    )


def summed_loss(model, batch: dict[str, torch.Tensor]) -> torch.Tensor:
    """How surprised the model is by the words that count, added up."""
    device = next(model.parameters()).device
    batch = {name: numbers.to(device) for name, numbers in batch.items()}
    logits = model(
        input_ids=batch["input_ids"],
        attention_mask=batch["attention_mask"],
    ).logits
    guesses = logits[:, :-1]                # after word i ...
    truth = batch["labels"][:, 1:]          # ... comes word i + 1
    return F.cross_entropy(
        guesses.flatten(0, 1),
        truth.flatten(),
        ignore_index=IGNORE,
        reduction="sum",
    )


def endless(rows: list[Row], batch_size: int, pad_id: int, seed: int) -> Iterator[dict[str, torch.Tensor]]:
    """All rows in a new order, again and again."""
    dice = random.Random(seed)
    while True:
        order = dice.sample(rows, len(rows))
        for start in range(0, len(order), batch_size):
            yield make_batch(order[start:start + batch_size], pad_id)


def numbers_kept(optimizer: torch.optim.Optimizer) -> int:
    """Counted, not calculated: Adam keeps two numbers for every weight that moves."""
    return sum(
        value.numel()
        for state in optimizer.state.values()
        for value in state.values()
        if torch.is_tensor(value) and value.ndim > 0    # not the step counter
    )
