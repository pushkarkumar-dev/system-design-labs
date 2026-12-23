"""How fast are the parts of the harness?

    python scripts/bench.py            about ten seconds
    python scripts/bench.py --quick    to see that it runs

A model needs many milliseconds for one answer, so none of this is the slow part
of a real evaluation. Prints rows for bench-results.json.
"""

import argparse
import json
import platform
import statistics
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.questions import sums  # noqa: E402
from src.toy_model import training_text  # noqa: E402
from src.v0_read_letter import prompt, read_letter  # noqa: E402
from src.v2_error_bars import compare, wilson  # noqa: E402
from src.v3_no_leaks import remove_leaked  # noqa: E402


def seconds(work, repeat: int, rounds: int) -> float:
    """The middle one of `rounds` measurements, for one call."""
    work()
    taken = []
    for _ in range(rounds):
        start = time.perf_counter()
        for _ in range(repeat):
            work()
        taken.append((time.perf_counter() - start) / repeat)
    return statistics.median(taken)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--quick", action="store_true")
    rounds = 1 if parser.parse_args().quick else 5

    sheet = sums(1000)
    dice = np.random.default_rng(0)
    a = dice.random(1000) < 0.72
    b = dice.random(1000) < 0.75
    documents = training_text(sums(20_000, seed=1).questions)
    letters = sum(map(len, documents))

    rows = [
        ("Build one prompt with four examples", lambda: prompt(sheet.examples, sheet.questions[0]), 5000),
        ("Read the letter in one answer", lambda: read_letter("The answer is C."), 20_000),
        ("Error bars of one score", lambda: wilson(72, 100), 100_000),
        ("Compare two models on 1,000 questions, 2,000 draws", lambda: compare(a, b, dice), 5),
        (
            f"Look for 1,000 questions in {letters / 1e6:.1f} MB of training text",
            lambda: remove_leaked(sheet.questions, documents),
            1,
        ),
    ]
    results = []
    for metric, work, repeat in rows:
        time_needed = seconds(work, max(1, repeat // (10 if rounds == 1 else 1)), rounds)
        results.append({"metric": metric, "value": f"{time_needed * 1e6:,.1f}", "unit": "µs"})
    print(json.dumps({"python": platform.python_version(), "numpy": np.__version__, "benchmarks": results}, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
