"""v0: train everything.

A copy of the whole model for every customer, and every weight in it may move.
That works, and nothing teaches a model more thoroughly.

What it costs: for every customer the whole model is trained, saved and kept
in memory. While it trains, Adam keeps two more numbers for each weight.
"""

from __future__ import annotations

import copy

from .generation import write
from .training import Training, train


def finetune(base, rows, steps: int = 60, lr: float = 0.02, **how) -> tuple[object, Training]:
    model = copy.deepcopy(base)
    for weight in model.parameters():
        weight.requires_grad = True
    run = train(model, rows, steps=steps, lr=lr, **how)
    return model, run


class WholeModels:
    """A server with one whole model in memory for every customer."""

    def __init__(self, tokenizer):
        self.tokenizer = tokenizer
        self.models = {}

    def add(self, customer: str, model) -> None:
        self.models[customer] = model

    def answer(self, customer: str, question: str, **how) -> str:
        model = self.models[customer]
        return write(model, self.tokenizer, question, **how)

    def numbers_in_memory(self) -> int:
        return sum(count_weights(model) for model in self.models.values())


def count_weights(model) -> int:
    return sum(weight.numel() for weight in model.parameters())
