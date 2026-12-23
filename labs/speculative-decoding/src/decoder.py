"""Writes a text with one of the four versions, and counts what it cost."""

from __future__ import annotations

from dataclasses import dataclass

from .models import Counted
from .speedup import Costs
from .v0_one_by_one import one_by_one
from .v1_guess_and_check import speculative_step
from .v2_adaptive import Tuner, adaptive_step
from .v3_tree import ShapeTuner, shaped_step

VERSIONS = ("v0", "v1", "v2", "v3")


@dataclass
class Run:
    tokens: list[int]  # the new text, without the prompt
    target_calls: int
    draft_calls: int
    guessed: int  # guesses that went to the target
    kept: int  # guesses that it kept
    time: float  # in readings of the big model's weights, see speedup.py
    speedup: float  # against v0 on the same machine

    @property
    def tokens_per_call(self) -> float:
        return len(self.tokens) / self.target_calls


def make_step(version, draft, target, dice, K, costs):
    """The switch: every version is a function from a text to its next tokens."""
    if version == "v0":
        return lambda text: one_by_one(text, target, dice)
    if version == "v1":
        return lambda text: speculative_step(text, draft, target, K, dice)
    if version == "v2":
        tuner = Tuner(costs)
        return lambda text: adaptive_step(text, draft, target, tuner, dice)
    if version == "v3":
        shape = ShapeTuner(costs)
        return lambda text: shaped_step(text, draft, target, shape, dice)
    raise ValueError(f"no version {version!r}, there is {', '.join(VERSIONS)}")


def until(new, end):
    """One call can guess on behind the end of the text. Nobody may get that."""
    if end in new:
        return new[: new.index(end) + 1]
    return new


def write(version, prompt, draft, target, dice, K=5, costs=None, length=50, end=None) -> Run:
    """Writes until the text has `length` new tokens or `end` was written."""
    if not prompt:
        raise ValueError("the prompt needs at least one token")
    costs = costs or Costs()
    draft, target = Counted(draft), Counted(target)
    step = make_step(version, draft, target, dice, K, costs)

    text = list(prompt)
    most = len(prompt) + length
    guessed = kept = 0
    time = 0.0
    done = False
    while not done:
        calls = draft.calls
        new = step(text)
        # Only the last word and the guesses are new to the big model. What it
        # knows about the text before them stays in its KV cache.
        checked = target.length - len(text) + 1
        time += costs.step(draft.calls - calls, checked)
        guessed += checked - 1
        kept += len(new) - 1

        new = until(new, end)
        text += new[: most - len(text)]
        done = end in new or len(text) == most

    tokens = text[len(prompt) :]
    one_by_one_time = len(tokens) * costs.step(0, 1)
    return Run(tokens, target.calls, draft.calls, guessed, kept, time, one_by_one_time / time)
