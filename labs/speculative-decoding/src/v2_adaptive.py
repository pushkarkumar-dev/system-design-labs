"""v2: as many guesses as pay.

v2 is v1 with a tuner. The tuner watches how many guesses the target keeps, and
picks K for the next step. When the draft is good it guesses far ahead. When the
draft is bad, or the server is full, it stops guessing (K = 0 is v0) and only
tries one guess now and then, to see whether things got better.

It must count right. After the first wrong guess the others are thrown away
without a test. They say nothing about the draft, so they don't count:

    good good WRONG thrown thrown     kept 2 of 3 tested, not 2 of 5

The problem of v2: it only stops the loss. With a weak draft it makes one guess
or none, and is hardly faster than v0.
"""

from .speedup import Costs, optimal_K
from .v1_guess_and_check import speculative_step

FADE = 0.95  # old steps count less: about the last 20 matter
TRY_AGAIN = 16  # while K is 0, every 16th step makes one guess


class Tuner:
    def __init__(self, costs: Costs, most: int = 8):
        self.costs = costs
        self.most = most
        self.steps = 0
        self.kept = 1.0  # nothing is known yet: start in the middle
        self.tested = 2.0

    @property
    def alpha(self) -> float:
        return self.kept / self.tested

    def choose(self) -> int:
        self.steps += 1
        K = optimal_K(self.alpha, self.costs, self.most)
        if K == 0 and self.steps % TRY_AGAIN == 0:
            return 1
        return K

    def learn(self, K: int, kept: int) -> None:
        if K == 0:
            return
        tested = min(kept + 1, K)
        self.kept = FADE * self.kept + kept
        self.tested = FADE * self.tested + tested


def adaptive_step(context, draft, target, tuner, dice):
    K = tuner.choose()
    tokens = speculative_step(context, draft, target, K, dice)
    tuner.learn(K, kept=len(tokens) - 1)
    return tokens
