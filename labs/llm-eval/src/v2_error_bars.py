"""v2: how much of the score is luck?

A test is a sample. With other questions of the same kind the same model would
get another score. So every result needs its error bars.

One score, `wilson`: 72 right of 100 means "between 62.5% and 79.9%". It works
at the ends too. 0 right of 10 does not mean "never right", it means "between 0%
and 27.8%".

Two models, `compare`: both answered the SAME questions. Where both are right or
both are wrong, nothing speaks for one of them. Only the questions on which they
differ count, so we compare question by question. Two separate error bars throw
that away, and are too wide to see a small difference.

The problem: error bars know about luck, and about nothing else. When a model
has seen the questions before, the result is certain and wrong.

E. B. Wilson, "Probable inference, the law of succession, and statistical
inference", 1927.
"""

import math
from dataclasses import dataclass

import numpy as np


def wilson(right: int, count: int) -> tuple[float, float]:
    """The true share lies in here, 95 times out of 100."""
    if count == 0:
        return 0.0, 1.0  # nothing was asked, so nothing is known
    z = 1.96
    middle = (right + z**2 / 2) / (count + z**2)
    spread = right * (count - right) / count + z**2 / 4
    half = z * math.sqrt(spread) / (count + z**2)
    return max(0.0, middle - half), min(1.0, middle + half)


@dataclass
class Gap:
    mean: float  # how much better b is, as a share of the questions
    low: float
    high: float
    luck: float  # see paired_bootstrap_test


def compare(a, b, dice) -> Gap:
    """How much better is b? a[i] and b[i] are the same question: right or not."""
    gaps = [int(y) - int(x) for x, y in zip(a, b, strict=True)]
    # The draws can only show what the sample contains. After 3 wins against 0
    # they would never show a loss, and call three questions a proof. So each
    # side gets one imagined win.
    means = draw_again(gaps + [1, -1], dice)
    low, high = np.percentile(means, [2.5, 97.5])
    luck = (np.sum(means <= 0) + 1) / (len(means) + 1)
    mean = sum(gaps) / len(gaps) if gaps else 0.0
    return Gap(mean, float(low), float(high), float(luck))


def draw_again(values, dice, draws: int = 2000):
    """The bootstrap: what would the average be with other questions?

    We have no others. So we draw from the ones we have, with repeats, as many
    as before, and look how far the average moves.
    """
    values = np.asarray(values, float)
    means = []
    for _ in range(draws):
        again = dice.choice(values, len(values))
        means.append(again.mean())
    return np.array(means)


def bootstrap_ci(values, dice) -> tuple[float, float]:
    """Error bars for the average of marks, seconds, prices.

    Not for right and wrong, that is what `wilson` is for: ten wrong answers
    drawn again are ten wrong answers, and the bars would say 0% to 0%.
    """
    if set(map(float, values)) <= {0.0, 1.0}:
        raise ValueError("right or wrong: use wilson(right, count)")
    low, high = np.percentile(draw_again(values, dice), [2.5, 97.5])
    return float(low), float(high)


def paired_bootstrap_test(a, b, dice) -> float:
    """Is b better than a? The share of draws in which it is not.

    Below 0.05 it is hardly luck. Decide BEFORE the test which one is b. Whoever
    looks first and then tests the winner is wrong twice as often. When it is
    open, use the error bars of `compare`.
    """
    return compare(a, b, dice).luck
