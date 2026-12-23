"""Measures the versions on this machine and prints a new bench-results.json.

  python bench.py --machine "<name of this machine>"

This is the toy with its few thousand numbers. The times say how the versions
compare, and nothing about the real Stable Diffusion.
"""

import argparse
import copy
import datetime
import json
import statistics
import sys
import tempfile
import time
from pathlib import Path

import torch

from src import v0_finetune, v1_rare_word, v2_prior, v3_lora
from src.diffusion import draw
from src.base import base_model
from src.world import your_pictures

STEPS = 400
REPEAT = 5


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--machine", required=True)
    options = parser.parse_args()
    torch.set_num_threads(1)
    base = base_model()
    result = {
        "hardware": options.machine,
        "date": datetime.date.today().isoformat(),
        "command": "python bench.py",
        "benchmarks": [*training(base), *changing_the_dog(base), *drawing(base)],
    }
    json.dump(result, sys.stdout, indent=2)
    print()


def training(base):
    versions = {"v0": v0_finetune, "v1": v1_rare_word, "v2": v2_prior, "v3": v3_lora}
    for name, version in versions.items():
        model = version.teach(base, your_pictures(), steps=STEPS)
        learned, _ = v3_lora.count(model)
        took = median_seconds(lambda: version.teach(base, your_pictures(), steps=STEPS))
        yield row(f"{name}, teach it one dog", took, "s", f"{STEPS} steps, {learned:,} numbers learn")


def changing_the_dog(base):
    model = v3_lora.put_strips_on(base, v3_lora.TARGETS)
    whole = copy.deepcopy(base)
    with tempfile.TemporaryDirectory() as folder:
        model_file, strips_file = Path(folder) / "model.pt", Path(folder) / "dog.pt"
        torch.save(whole.state_dict(), model_file)
        v3_lora.save(model, strips_file)
        took = median_seconds(lambda: whole.load_state_dict(torch.load(model_file, weights_only=True)))
        yield row("v2, load another dog", 1000 * took, "ms", f"file of {model_file.stat().st_size:,} bytes")
        took = median_seconds(lambda: v3_lora.load(base, strips_file))
        yield row("v3, load another dog", 1000 * took, "ms", f"file of {strips_file.stat().st_size:,} bytes")


def drawing(base):
    model = v3_lora.put_strips_on(base, v3_lora.TARGETS)
    for name, which in {"v2, no strips": base, "v3, with strips": model}.items():
        took = median_seconds(lambda: draw(which, "a dog", count=300))
        yield row(f"{name}, draw 300 pictures", 1000 * took, "ms", "25 steps")


def median_seconds(work) -> float:
    times = []
    for _ in range(REPEAT):
        start = time.perf_counter()
        work()
        times.append(time.perf_counter() - start)
    return statistics.median(times)


def row(metric: str, value: float, unit: str, note: str) -> dict:
    return {"metric": metric, "value": f"{value:.3g}", "unit": unit, "note": f"median of {REPEAT}, {note}"}


if __name__ == "__main__":
    main()
