"""Counts the tokens of a run, and stops the run when its budget is used up."""

from __future__ import annotations

import os
from typing import Callable


class Stopped(RuntimeError):
    """The run ended without an answer. The message says why."""


def tokens(text: str) -> int:
    """A rule of thumb for English: four characters are about one token."""
    return round(len(text) / 4)


class Meter:
    def __init__(self, budget: int | None = None):
        self.budget = budget
        self.prompts: list[int] = []  # the size of every prompt, in order
        self.written = 0  # tokens the model wrote
        self.fresh = 0  # sent, and not the same as the beginning of the prompt before
        self._before = ""

    @property
    def sent(self) -> int:
        return sum(self.prompts)

    def ask(self, model: Callable[[str], str], prompt: str) -> str:
        """One call of the model. It remembers nothing, so the whole prompt is
        sent and paid for every time. A call that is too expensive is not made."""
        size = tokens(prompt)
        used = self.sent + self.written
        if self.budget is not None and used + size > self.budget:
            raise Stopped(f"the budget of {self.budget} tokens is used up")
        self.prompts.append(size)
        # A server with a prompt cache only works on what comes after the part it
        # has seen before. That part always starts at the first character.
        same = len(os.path.commonprefix([self._before, prompt]))
        self.fresh += tokens(prompt[same:])
        self._before = prompt

        reply = model(prompt)
        self.written += tokens(reply)
        return reply
