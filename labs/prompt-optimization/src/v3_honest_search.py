"""v3: choose with more tickets, and test the winner with fresh ones.

  - 40 validation tickets instead of 5. A good prompt and a lucky prompt look less
    alike.
  - The winner is tested on 100 tickets that had no part in the choice. That score
    is the one to report. It is used once: whoever looks, changes the prompt and
    looks again has turned the test into validation.

More tickets mean more calls, and calls cost money. So there is a limit. When it
is reached, the search stops, keeps the trials that are finished, and says how
many that were. The calls for the last test are put aside at the start.

The problem that stays: all tickets are from today. Tomorrow the shop has a new
rule, and nothing in this score will tell.
"""

from __future__ import annotations

from dataclasses import dataclass

from .v0_instruction import INSTRUCTION, Prompt, score
from .v2_search import Trial, search, winner


class OutOfCalls(Exception):
    """The limit is reached. The answer is not wrong, there is none."""


class Limited:
    """The model with a limit for its calls."""

    def __init__(self, llm, calls: int):
        self.llm = llm
        self.left = calls
        self.used = 0

    def __call__(self, prompt: str) -> str:
        if self.left == 0:
            raise OutOfCalls("no calls left")
        self.left -= 1
        self.used += 1
        return self.llm(prompt)


@dataclass(frozen=True)
class Report:
    prompt: Prompt
    chosen_with: float  # the score that made it win, too good to be true
    score: float  # on fresh tickets: this one counts
    trials: int  # finished ones


def honest_search(
    llm, pool, validation, test, trials, dice,
    calls=5000, instructions=(INSTRUCTION,),
):
    limited = Limited(llm, calls - len(test))
    history = []
    try:
        for _ in range(trials):
            history += search(
                limited, pool, validation, 1, dice, instructions)
    except OutOfCalls:
        pass  # the trial that was not finished does not count
    if not history:
        raise ValueError(f"{calls} calls are not enough for one trial and the test")

    best: Trial = winner(history)
    fresh = score(llm, best.prompt, test)
    return Report(best.prompt, best.score, fresh, len(history))
