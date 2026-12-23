"""What a process for every call costs, and what running side by side saves.

    python scripts/bench.py --machine "name of the machine, memory"

Prints the whole bench-results.json. The numbers are medians of --rounds rounds.
"""

from __future__ import annotations

import argparse
import asyncio
import datetime
import json
import platform
import statistics
import sys
import time
from pathlib import Path
from typing import Callable

LAB = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(LAB), str(LAB / "scripts")]

from src.agent import SHOP
from src.v1_function_call import Agent as V1
from src.v1_function_call import Tool
from src.v2_async import Agent as V2


def wait_100_ms() -> str:
    """Stands for a tool that asks another server"""
    time.sleep(0.1)
    return "done"


SUM = '{"name": "calculator", "arguments": {"expression": "120 / 15"}}'
FOUR = ['{"name": "wait_100_ms", "arguments": {}}'] * 4


def median_ms(rounds: int, work: Callable[[], object]) -> float:
    times = []
    for _ in range(rounds):
        start = time.perf_counter()
        work()
        times.append((time.perf_counter() - start) * 1000)
    return statistics.median(times)


def main() -> None:
    options = argparse.ArgumentParser()
    options.add_argument("--machine", required=True)
    options.add_argument("--rounds", type=int, default=50)
    given = options.parse_args()

    import bench  # so that the child process finds wait_100_ms in a module

    tools = [*SHOP, Tool(bench.wait_100_ms, {"type": "object", "properties": {}})]
    v1, v2 = V1(tools, None), V2(tools, None)
    rows = {
        "One call, v1 (inside our program)": median_ms(given.rounds, lambda: v1.call(SUM)),
        "One call, v2 (a process of its own)": median_ms(given.rounds, lambda: asyncio.run(v2.call(SUM))),
        "Four tools of 100 ms, v1 (one after the other)": median_ms(
            max(3, given.rounds // 10), lambda: [v1.call(c) for c in FOUR]
        ),
        "Four tools of 100 ms, v2 (side by side)": median_ms(
            max(3, given.rounds // 10), lambda: asyncio.run(v2.side_by_side(FOUR))
        ),
    }
    print(
        json.dumps(
            {
                "hardware": given.machine,
                "date": datetime.date.today().isoformat(),
                "command": f"python scripts/bench.py --rounds {given.rounds}",
                "software": f"Python {platform.python_version()}, {platform.system()} {platform.release()}",
                "benchmarks": [
                    {"metric": metric, "value": f"{value:.3g}", "unit": "ms"} for metric, value in rows.items()
                ],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
