"""Measures the versions on this machine and prints a new bench-results.json.

  python bench.py --machine "<name of this machine>"                 the toy, seconds
  python bench.py --machine "<name of this machine>" --model gpt2    GPT-2, minutes

Speed does not depend on what the strips say, so they are random here. Every
answer has the same number of words, whatever the model would like to say.
GPT-2 is written to the temporary folder once (500 MB), and deleted again.
"""

import argparse
import copy
import datetime
import json
import statistics
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import torch

from src import toy
from src.dataset import get_example_dataset, to_rows
from src.server import Base, load_base
from src.training import train
from src.v1_lora import Adapter, inject_lora, lora_layers, put_on, same_weights, take_adapter
from src.v2_swap import AdapterServer
from src.v3_batch import BatchServer

STEPS = 10
REPEAT = 20
WORDS = 20


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--machine", required=True)
    parser.add_argument("--model", default="toy")
    options = parser.parse_args()
    base = load_base(options.model)
    result = {
        "hardware": options.machine,
        "date": datetime.date.today().isoformat(),
        "command": f"python bench.py --model {options.model}",
        "benchmarks": [*training(base), *changing_the_customer(base), *serving(base)],
    }
    json.dump(result, sys.stdout, indent=2)
    print()


def training(base: Base):
    """The same rows and the same loop. Only the list of weights that may move is different."""
    if base.name == "toy":
        rows = toy.rows(toy.HARBOUR)
    else:
        rows = to_rows(get_example_dataset(), base.tokenizer)[:4]
    ways = {
        "v0, all weights": copy.deepcopy(base.model).requires_grad_(True),
        "v1, strips only": inject_lora(same_weights(base.model), base.targets, base.how["rank"]),
    }
    for name, model in ways.items():
        train(model, rows, steps=1, lr=1e-4, pad_id=base.tokenizer.pad_token_id)       # warm up
        start = time.perf_counter()
        run = train(model, rows, steps=STEPS, lr=1e-4, pad_id=base.tokenizer.pad_token_id)
        took = (time.perf_counter() - start) / STEPS
        yield row(f"One training step, {name}", 1000 * took, "ms", f"mean of {STEPS} steps, {run.learned:,} weights")


def changing_the_customer(base: Base):
    adapter = random_adapter(base, seed=1)
    model = inject_lora(same_weights(base.model), base.targets)
    layers = lora_layers(model)
    whole = copy.deepcopy(base.model)
    with tempfile.TemporaryDirectory() as folder:
        model_file, strips_file = Path(folder) / "model.pt", Path(folder) / "strips.pt"
        torch.save(whole.state_dict(), model_file)
        adapter.save(strips_file)
        ways = {
            "v0, load a whole model": (
                lambda: whole.load_state_dict(torch.load(model_file, weights_only=True)),
                f"file of {model_file.stat().st_size:,} bytes",
            ),
            "v2, load the strips": (
                lambda: put_on(layers, Adapter.load(strips_file)),
                f"file of {strips_file.stat().st_size:,} bytes",
            ),
            "v2, strips already in memory": (lambda: put_on(layers, adapter), "no file"),
        }
        for name, (change, note) in ways.items():
            yield row(f"Change the customer, {name}", 1000 * median_seconds(change), "ms",
                      f"median of {REPEAT}, {note}")


def serving(base: Base):
    for customers in (1, 2, 4, 8):
        names = [f"customer-{i}" for i in range(customers)]
        swap = AdapterServer(base.model, NeverEnds(base.tokenizer), base.targets)
        batch = BatchServer(base.model, NeverEnds(base.tokenizer), base.targets, rank=base.how["rank"])
        for i, name in enumerate(names):
            swap.add(name, random_adapter(base, seed=i))
            batch.add(name, random_adapter(base, seed=i))
        batch.start()
        for version, server in {"v2": swap, "v3": batch}.items():
            ask(server, base, names)        # warm up
            start = time.perf_counter()
            ask(server, base, names)
            took = time.perf_counter() - start
            yield row(f"{version}, {customers} customers ask at once", customers * WORDS / took, "words/s",
                      f"{WORDS} words each, the last one is done after {1000 * took:.0f} ms")
        batch.stop()


def ask(server, base: Base, names: list[str]) -> None:
    question = base.form("where is my order?")
    with ThreadPoolExecutor(len(names)) as people:
        list(people.map(lambda name: server.answer(name, question, max_words=WORDS), names))


class NeverEnds:
    """The tokenizer of the base, but no word ends an answer."""

    eos_token_id = -1

    def __init__(self, tokenizer):
        self.encode = tokenizer.encode
        self.decode = tokenizer.decode
        self.pad_token_id = tokenizer.pad_token_id


def random_adapter(base: Base, seed: int) -> Adapter:
    rank, alpha = base.how["rank"], base.how["alpha"]
    model = inject_lora(same_weights(base.model), base.targets, rank, alpha, seed)
    dice = torch.Generator().manual_seed(seed)
    for layer in lora_layers(model).values():
        layer.lora_B.data.normal_(0, 0.01, generator=dice)
    return take_adapter(model, rank, alpha)


def median_seconds(work) -> float:
    times = []
    for _ in range(REPEAT):
        start = time.perf_counter()
        work()
        times.append(time.perf_counter() - start)
    return statistics.median(times)


def row(metric: str, value: float, unit: str, note: str) -> dict:
    short = f"{value:.3g}" if value < 1000 else f"{value:,.0f}"
    return {"metric": metric, "value": short, "unit": unit, "note": note}


if __name__ == "__main__":
    main()
