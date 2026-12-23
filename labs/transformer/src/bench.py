"""How fast it is, measured on the computer that runs this.

  python src/bench.py            prints the numbers
  python src/bench.py --save     also writes them to bench-results.json

The models are not trained first: the speed does not depend on the weights.
"""

import json
import statistics
import sys
import time

import torch

import v2_gpt
import v3_kv_cache
from texts import LAB
from train import Plan, best_device, clock, machine, make_optimizer, plan_for, train


def training_speed(model, batch, every):
    """Tokens per second. The first `every` steps warm up and do not count."""
    size = model.config
    rows = torch.randint(size.vocab_size, (4 * batch, size.context_length + 1))
    plan = Plan(steps=6 * every, batch=batch, rate=1e-3, every=every)
    log = list(train(model, make_optimizer(model), rows, rows[:1], plan))
    return statistics.median(line["tokens_per_sec"] for line in log[2:])


def writing_speed(write, count, device):
    """Tokens per second: the middle one of five runs, after one to warm up."""
    seconds = []
    for _ in range(6):
        begin = clock(device)
        write()
        seconds.append(clock(device) - begin)
    return count / statistics.median(seconds[1:])


def measure(name, size, batch, every):
    """The rows of one model: training, then the same text written by v2 and by v3."""
    torch.manual_seed(0)
    model = v2_gpt.GPT(size)
    device = best_device(model)
    model.to(device)
    cache = v3_kv_cache.Cache(model)
    window = size.context_length
    quarter, rest = window // 4, window - window // 4

    def row(metric, speed, note):
        return {"metric": f"{name}: {metric}", "value": f"{speed:,.0f}", "unit": "tokens/s", "note": note}

    yield row("training", training_speed(model, batch, every),
              f"{batch} texts of {window} tokens in each step, on {device.type}")
    for start, count, when in (
        (quarter, rest, "until the window is full"),
        (window, quarter, "when the window is full"),
    ):
        ids = torch.randint(size.vocab_size, (1, start), device=device)
        note = f"{count} tokens after a prompt of {start}, one text, on {device.type}"
        yield row(f"v2 writes {when}", writing_speed(
            lambda: v2_gpt.generate(model, ids, count), count, device), note)
        yield row(f"v3 writes {when}", writing_speed(
            lambda: v3_kv_cache.generate(model, ids, count, cache), count, device), note)


def main():
    rows = []
    for text in ("cafe", "shakespeare"):
        size, plan = plan_for(text)
        for row in measure(text, size, plan.batch, every=20):
            print(f"{row['metric']:45} {row['value']:>10} {row['unit']}   {row['note']}", flush=True)
            rows.append(row)
    if "--save" in sys.argv:
        biggest = best_device(v2_gpt.GPT(size))
        (LAB / "bench-results.json").write_text(json.dumps({
            "hardware": machine(biggest),
            "note": f"python src/bench.py --save, {time.strftime('%Y-%m-%d')}, torch {torch.__version__}",
            "benchmarks": rows,
        }, indent=2) + "\n")


if __name__ == "__main__":
    main()
