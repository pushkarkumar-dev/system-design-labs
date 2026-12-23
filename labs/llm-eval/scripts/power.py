"""How many questions does it take to see that one model is better?

    python scripts/power.py            some minutes
    python scripts/power.py --quick    fewer tries, rough numbers

This plays the test many times with two models whose truth is known, and counts.
The numbers come from chance alone, so they don't depend on the machine.
"""

import argparse
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.harness import judge  # noqa: E402
from src.v2_error_bars import compare, wilson  # noqa: E402


def play(count, worse, gap, differ, dice):
    """Two models answer `count` questions: right or not, for each of them.

    worse    share that the worse model gets right
    gap      how much better the other one is
    differ   share of questions that only one of them gets right
    """
    only_b = (differ + gap) / 2
    only_a = (differ - gap) / 2
    both = worse - only_a
    kind = dice.choice(4, count, p=[both, only_a, only_b, 1 - both - only_a - only_b])
    return kind <= 1, (kind == 0) | (kind == 2)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--quick", action="store_true")
    tries = 100 if parser.parse_args().quick else 1000
    dice = np.random.default_rng(0)

    print("Model A is right 72 times out of 100, model B 75 times, and they differ on 20%.")
    print(f"{'questions':>10}{'A scores higher':>17}{'separate bars see it':>22}{'compare sees it':>17}")
    for count in (10, 100, 1000, 3000):
        wrong = separate = paired = 0
        for _ in range(tries):
            a, b = play(count, 0.72, 0.03, 0.20, dice)
            wrong += a.sum() > b.sum()
            separate += wilson(a.sum(), count)[1] < wilson(b.sum(), count)[0]
            paired += judge(compare(a, b, dice)) == "b is better"
        print(f"{count:10}{wrong / tries:17.1%}{separate / tries:22.1%}{paired / tries:17.1%}")

    print("\nThe smallest gap that `paired_bootstrap_test` finds 4 times out of 5, in points:")
    for differ in (0.2, 0.4):
        for count in (100, 500, 1000):
            formula = (1.645 + 0.842) * math.sqrt(differ / count)
            found = smallest_gap(count, differ, formula, tries // 4, dice)
            print(f"{count:10} questions, they differ on {differ:.0%}: {100 * found:4.1f}   formula {100 * formula:4.1f}")


def smallest_gap(count, differ, start, tries, dice) -> float:
    """Tries some gaps around the formula and draws a line through the results."""
    gaps = start * np.linspace(0.7, 1.3, 7)
    found = []
    for gap in gaps:
        hits = sum(compare(*play(count, 0.6, gap, differ, dice), dice).luck < 0.05 for _ in range(tries))
        found.append(hits / tries)
    slope, base = np.polyfit(gaps, found, 1)
    return (0.8 - base) / slope


if __name__ == "__main__":
    main()
