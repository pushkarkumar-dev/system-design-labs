"""When does guessing pay? Tokens per call, and what a call costs.

The unit of time is one reading of the big model's weights from memory. That is
what one call costs as long as only a few tokens are computed in it.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass
class Costs:
    """draft: the time of one call of the small model.

    spare: how many tokens the big model can compute while its weights are read.
        153 is what the data sheet of an A100 gives for 16-bit weights:
        312e12 operations a second, 2.039e12 bytes a second, two bytes and two
        operations for each weight. A real GPU reaches less of both.

    batch: how many requests are served together. They all share the spare time.
    """

    draft: float = 0.2
    spare: float = 153
    batch: int = 1

    def step(self, draft_calls: int, tokens: int) -> float:
        """draft_calls guesses, then one call of the big model for `tokens` tokens."""
        check = max(1.0, self.batch * tokens / self.spare)
        return draft_calls * self.draft + check


def expected_speedup(alpha: float, K: int) -> float:
    """Tokens per call of the target: 1 + alpha + alpha^2 + ... + alpha^K.

    alpha is the chance that a guess is kept when all guesses before it were
    kept. The 1 is the repair or the bonus: every call gives at least one token.
    This does not count the time of the draft yet.
    """
    return sum(alpha**i for i in range(K + 1))


def expected_net_speedup(alpha: float, K: int, costs: Costs) -> float:
    """How much faster than v0, with the time of the draft."""
    one_by_one = costs.step(0, 1)
    with_guesses = costs.step(K, K + 1)
    return expected_speedup(alpha, K) * one_by_one / with_guesses


def break_even_draft_cost(alpha: float, K: int) -> float:
    """The draft may cost this much (1.0 = as much as the target) before v1 is slower than v0."""
    return (expected_speedup(alpha, K) - 1) / K


def optimal_K(alpha: float, costs: Costs, most: int = 8) -> int:
    """The number of guesses that pays best. 0 means: don't guess."""

    def speed(K):
        return expected_net_speedup(alpha, K, costs)

    return max(range(most + 1), key=speed)


def implied_alpha(tokens_per_call: float, K: int) -> float:
    """Turns expected_speedup around: which alpha gives this many tokens per call?

    Dashboards often show kept / guessed. That is not alpha: the guesses behind
    the first wrong one were thrown away without a test. At alpha 0.82 and K = 5
    the dashboard shows 0.57.
    """
    low, high = 0.0, 1.0
    for _ in range(60):
        middle = (low + high) / 2
        if expected_speedup(middle, K) < tokens_per_call:
            low = middle
        else:
            high = middle
    return (low + high) / 2
