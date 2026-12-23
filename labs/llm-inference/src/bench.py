"""Measures the four versions with the real GPT-2, on this machine.

    python -m src.bench --machine "the name of this machine"

It writes bench-results.json, with the machine, the date and the command. It measures two things:

    one token    how long the pass takes that writes token number n, without and with a KV cache
    a rush       16 people come at the same moment, and nobody knows how long the answers will be
"""

from __future__ import annotations

import argparse
import json
import platform
import random
import statistics
import time
from datetime import date
from pathlib import Path

from . import build
from .engine import Request, Row

FILE = Path(__file__).parent.parent / "bench-results.json"
NAMES = ["v0, reads everything again", "v1, KV cache", "v2, static batch", "v3, continuous batching"]
END = -1


def one_token(model, length: int, cache: bool, times: int = 7) -> float:
    """Milliseconds for the pass that reads token number `length` and writes the next one."""
    request = Request([1] * length)
    if cache:
        request.slots = range(length)
        model.read([Row(request, request.prompt[:-1])])
        request.cached = length - 1
    took = []
    for _ in range(times):
        start = time.perf_counter()
        model.read([Row(request, request.prompt[request.cached :])])
        took.append(1000 * (time.perf_counter() - start))
    return statistics.median(took)


class Ends:
    """The real model does the work, but every answer ends where the plan says. GPT-2 alone would go
    on and on. The engine does not know the plan, only the limit."""

    def __init__(self, model) -> None:
        self.model = model
        self.context, self.slots = model.context, model.slots
        self.plan: dict[Request, int] = {}

    def read(self, rows: list[Row]) -> list[int]:
        tokens = self.model.read(rows)
        return [END if len(r.answer) + 1 == self.plan[r] else t for (r, _), t in zip(rows, tokens)]


def rush(version: int, model, people=16, longest_prompt=100, limit=200, seats=8) -> dict:
    """Most answers are short and a few are long, 50 tokens on average."""
    dice = random.Random(0)
    model = Ends(model)
    engine = build(version, model, seats)
    requests = []
    for _ in range(people):
        prompt = [dice.randrange(1, 100) for _ in range(dice.randint(10, longest_prompt))]
        request = Request(prompt, limit, stop=frozenset([END]))
        model.plan[request] = min(limit, 1 + int(dice.expovariate(1 / 50)))
        requests.append(request)
    start = time.perf_counter()
    for request in requests:
        engine.submit(request)
    engine.run()
    took = time.perf_counter() - start
    first = [r.time_to_first_token for r in requests]
    return {
        "tokens a second": engine.tokens_written / took,
        "first word, the middle one": statistics.median(first),
        "first word, the last one": max(first),
        "passes": engine.passes,
        "sent back": engine.stats().get("preemptions", 0),
    }


def measure(model, lengths=(16, 128, 512, 1000), **options) -> list[dict]:
    """All rows for bench-results.json."""
    rows = [{
        "metric": f"KV cache for {model.slots:,} tokens",
        "value": f"{model.bytes_per_slot * model.slots / 1e6:.1f}",
        "unit": "MB",
        "note": f"counted on the tensor, {model.bytes_per_slot:,} bytes for each token",
    }]
    for length in lengths:
        for cache, name in ((False, "without a cache"), (True, "with a KV cache")):
            value = f"{one_token(model, length, cache):.1f}"
            rows.append({"metric": f"One token when the text is {length:,} long, {name}", "value": value, "unit": "ms"})
    for version, name in enumerate(NAMES):
        got = rush(version, model, **options)
        note = f"{got['passes']} passes, {got['sent back']} sent back"
        for what, unit, digits in (
            ("tokens a second", "tokens/s", 1),
            ("first word, the middle one", "s", 2),
            ("first word, the last one", "s", 2),
        ):
            value = f"{got[what]:.{digits}f}"
            rows.append({"metric": f"A rush, {what} ({name})", "value": value, "unit": unit, "note": note})
    return rows


def main() -> None:
    import torch

    from .model import load

    parser = argparse.ArgumentParser(description="Measure the four versions with the real GPT-2.")
    parser.add_argument("--machine", required=True, help="the name that stands next to the numbers")
    parser.add_argument("--device", default="cpu", help="cpu, cuda or mps")
    args = parser.parse_args()
    model, _ = load(device=args.device)
    one_token(model, 100, cache=False)  # the first passes are slower, so they do not count
    rows = measure(model)
    result = {
        "hardware": f"{args.machine}, {args.device}",
        "date": date.today().isoformat(),
        "command": f'python -m src.bench --machine "{args.machine}" --device {args.device}',
        "software": f"Python {platform.python_version()}, torch {torch.__version__}, {torch.get_num_threads()} threads",
        "note": "GPT-2 (124M), float32. One token: the middle of 7. "
        "A rush: 16 people at once, prompts of 10 to 100 tokens, answers of 50 on average and 200 at most, "
        "8 seats, 1,024 slots.",
        "benchmarks": rows,
    }
    FILE.write_text(json.dumps(result, indent=2) + "\n")
    for row in rows:
        print(f"{row['value']:>10} {row['unit']:9} {row['metric']}")


if __name__ == "__main__":
    main()
