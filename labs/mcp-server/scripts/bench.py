"""What one quick call costs: a line through a pipe, a POST, and a question with its answer.

    python scripts/bench.py --machine "name of the machine, memory"

Prints the whole bench-results.json. The numbers are medians of --rounds calls, one after the
other. Each server is a program of its own, and every POST opens a new connection.
"""

from __future__ import annotations

import argparse
import contextlib
import datetime
import json
import os
import platform
import socket
import statistics
import subprocess
import sys
import time
from pathlib import Path
from typing import Callable, Iterator

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src.client import Client, Pipe, Post


def command(*more: str) -> list[str]:
    return [sys.executable, "-m", "src.example_server", *more]


@contextlib.contextmanager
def over_http(version: str) -> Iterator[Post]:
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    secret = {**os.environ, "MCP_SECRET": "only for this bench"}
    child = subprocess.Popen(command("--version", version, "--port", str(port)), cwd=LAB, env=secret)
    try:
        for _ in range(200):
            with contextlib.suppress(OSError), socket.create_connection(("127.0.0.1", port)):
                break
            time.sleep(0.05)
        yield Post(f"http://127.0.0.1:{port}/mcp")
    finally:
        child.terminate()
        child.wait()


def median_ms(rounds: int, work: Callable[[], object]) -> float:
    work()  # the first call also loads things
    times = []
    for _ in range(rounds):
        start = time.perf_counter()
        work()
        times.append((time.perf_counter() - start) * 1000)
    return statistics.median(times)


def main() -> None:
    options = argparse.ArgumentParser()
    options.add_argument("--machine", required=True)
    options.add_argument("--rounds", type=int, default=500)
    given = options.parse_args()

    rows = {}
    pipe = Pipe(command(), cwd=LAB)
    rows["A quick call, v0 (one line through a pipe)"] = median_ms(given.rounds, lambda: Client(pipe).tool("jobs"))
    pipe.close()
    for version in ("v1", "v2", "v3"):
        with over_http(version) as post:
            rows[f"A quick call, {version} (one POST)"] = median_ms(given.rounds, lambda: Client(post).tool("jobs"))
            if version == "v3":
                no = Client(post, user=lambda question: False)
                rows["A call that asks first, v3 (two POSTs, the user says no at once)"] = median_ms(
                    given.rounds, lambda: no.tool("stop_job", job="big-model")
                )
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
