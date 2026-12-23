"""What the executor itself costs. The nodes here do no work.

    python scripts/bench.py --machine "name of the machine, memory"

Prints the whole bench-results.json. Times are medians of --rounds rounds.
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import platform
import statistics
import sys
import time
from pathlib import Path
from typing import Callable

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src import CachingExecutor, Executor
from src.nodes import NODES


def median_ms(rounds: int, work: Callable[[], object]) -> float:
    times = []
    for _ in range(rounds):
        start = time.perf_counter()
        work()
        times.append((time.perf_counter() - start) * 1000)
    return statistics.median(times)


def chain(length: int) -> dict:
    """Every node waits for the one before it."""
    workflow = {"0": {"class_type": "Same", "inputs": {"value": 1}}}
    for i in range(1, length):
        workflow[str(i)] = {"class_type": "Same", "inputs": {"value": [str(i - 1), 0]}}
    return workflow


def main() -> None:
    options = argparse.ArgumentParser()
    options.add_argument("--machine", required=True)
    options.add_argument("--rounds", type=int, default=200)
    options.add_argument("--hash-mb", type=int, default=256)
    given = options.parse_args()

    NODES["Same"] = lambda value: (value,)
    rows = []

    def row(metric: str, ms: float, note: str = "") -> None:
        rows.append({"metric": metric, "value": f"{ms:.3g}", "unit": "ms", "note": note})

    for length in (10, 100):
        workflow = chain(length)
        v0, v1 = Executor(), CachingExecutor()
        v1.run(workflow)
        row(f"{length} nodes in a row, v0", median_ms(given.rounds, lambda: v0.run(workflow)))
        row(f"{length} nodes in a row, v1, all from the cache", median_ms(given.rounds, lambda: v1.run(workflow)),
            "the order, one recipe for each node, one look in the cache")
    data = bytes(given.hash_mb * 1_000_000)
    row(f"SHA-256 of {given.hash_mb} MB", median_ms(3, lambda: hashlib.sha256(data).digest()),
        "what it would cost to use the results themselves as the key")

    print(json.dumps({
        "hardware": given.machine,
        "date": datetime.date.today().isoformat(),
        "command": f"python scripts/bench.py --rounds {given.rounds} --hash-mb {given.hash_mb}",
        "software": f"Python {platform.python_version()}, {platform.system()} {platform.release()}",
        "benchmarks": rows,
    }, indent=2))


if __name__ == "__main__":
    main()
