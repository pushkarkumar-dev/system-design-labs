"""Speed of v0 and v1, and how often the memory of v1 already knows a text.

    python scripts/bench.py --machine "name of the machine, memory" --devices cpu,mps > bench-results.json
    python scripts/bench.py --machine "..." --only hits

The hit rates are counted, not timed: they come out the same on every machine.
"""

from __future__ import annotations

import argparse
import datetime
import json
import platform
import statistics
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src.v1_batched import Batcher, Memory

DISTINCT, ASKED, ROOM = 100_000, 200_000, 10_000


def hit_rate(numbers: np.ndarray) -> float:
    """Ask for these texts in this order, and count how often the memory has them."""
    memory = Memory(size=ROOM)
    nothing = np.zeros(1)
    for number in numbers:
        text = str(number)
        if memory.get("m", text) is None:
            memory.put("m", text, nothing)
    return 100 * memory.hits / ASKED


def measure_hits() -> list[dict]:
    # One random stream, drawn in the order of the run of 2026-10-11, so the same texts are asked
    random = np.random.default_rng(0)
    even = random.integers(0, DISTINCT, size=ASKED)

    def zipf(s: float) -> np.ndarray:  # s = 1: the second text is asked half as often as the first
        weights = 1 / np.arange(1, DISTINCT + 1) ** s
        return random.choice(DISTINCT, size=ASKED, p=weights / weights.sum())

    zipf(0.8)  # that run drew this one in between
    popular = zipf(1.0)
    note = f"{ASKED:,} requests over {DISTINCT:,} texts, room for {ROOM:,}, seed 0"
    return [
        {"metric": "Memory hit rate, popular texts (Zipf s=1.0)", "value": f"{hit_rate(popular):.1f}", "unit": "%", "note": note},
        {"metric": "Memory hit rate, every text as popular as any other", "value": f"{hit_rate(even):.1f}", "unit": "%", "note": note},
    ]


def median(work, rounds: int) -> float:
    work()  # the first call is slow
    times = []
    for _ in range(rounds):
        start = time.perf_counter()
        work()
        times.append(time.perf_counter() - start)
    return statistics.median(times)


def measure_speed(device: str, rounds: int) -> list[dict]:
    from src.models import Model

    model = Model(device=device)
    short = (LAB / "data" / "probe_texts.txt").read_text().strip().split("\n")
    long = [" ".join(short[i : i + 12])[:1190] for i in range(0, 384, 12)]
    rows = []
    for kind, texts in (("short", short[:32]), ("chunk-length", long[:32])):
        for count in (1, 32):
            seconds = median(lambda: model.encode(texts[:count]), rounds)
            rows.append(row(f"encode(), {count} {kind} texts per call ({device})", count / seconds, f"{1000 * seconds:.3g} ms per call"))
    for callers in (1, 32):
        batcher = Batcher(model, Memory(size=1)).start()  # room for one: every text is computed
        asked = short[: callers * 8]
        waits: list[float] = []  # how long each caller waited for its answer

        def one(text: str) -> None:
            start = time.perf_counter()
            batcher.embed([text])
            waits.append(time.perf_counter() - start)

        with ThreadPoolExecutor(callers) as crowd:
            seconds = median(lambda: list(crowd.map(one, asked)), rounds)
        batcher.stop()
        note = f"{len(asked)} texts in {1000 * seconds:.3g} ms, p50 latency {1000 * statistics.median(waits):.3g} ms"
        rows.append(row(f"v1, {callers} callers at once, one short text each ({device})", len(asked) / seconds, note))
    return rows


def row(metric: str, per_second: float, note: str) -> dict:
    print(f"{metric}: {per_second:.0f} texts per second", file=sys.stderr, flush=True)
    return {"metric": metric, "value": f"{per_second:.0f}", "unit": "texts/sec", "note": note}


def main() -> None:
    options = argparse.ArgumentParser()
    options.add_argument("--machine", required=True)
    options.add_argument("--devices", default="cpu", help="for example cpu,mps or cpu,cuda")
    options.add_argument("--rounds", type=int, default=7)
    options.add_argument("--only", choices=["hits", "speed"])
    given = options.parse_args()

    rows = [] if given.only == "speed" else measure_hits()
    if given.only != "hits":
        for device in given.devices.split(","):
            rows += measure_speed(device, given.rounds)
    command = "python scripts/bench.py " + (f"--only {given.only} " if given.only else "") + f"--devices {given.devices}"
    software = f"Python {platform.python_version()}, {platform.system()} {platform.release()}"
    head = {"hardware": given.machine, "date": datetime.date.today().isoformat(), "command": command, "software": software}
    print(json.dumps({**head, "benchmarks": rows}, indent=2))


if __name__ == "__main__":
    main()
