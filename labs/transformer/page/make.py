"""Makes the file that the page of this lab runs on: small models, really trained.

  python page/make.py        a few minutes on a laptop

The page loads the weights into its own JavaScript, src/live/labs/transformer/gpt.js,
and shows the numbers that come out there. tests/test_page.py checks that PyTorch
gets the same ones. Nothing in src/ needs this folder.

Every weight becomes a whole number from -127 to 127, with one scale for each row.
The rounded weights are the model: PyTorch gets the same ones back.
"""

import base64
import json
import math
import random
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict
from pathlib import Path

import numpy
import torch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))

import texts
import train
from v2_gpt import GPTConfig, only_reading

FILE = HERE.parents[2] / "src/live/labs/transformer/run.json"

MODELS = {
    # name: (version, does it have its mask?)
    "v0": (0, True),
    "v1": (1, True),
    "v2": (2, True),  # v3 has the same weights
    "v2 without mask": (2, False),  # for the first mission of the page
}


# ── Weights to text, and back ────────────────────────────────────────────────

def pack(model):
    """The weights of a model as text: small enough for a page."""
    tables, scales, numbers = [], [], []
    for name, p in model.named_parameters():
        table = p.detach().reshape(-1, p.size(-1))  # a single row stays a row
        scale = table.abs().amax(dim=1).clamp(min=1e-8) / 127
        tables.append([name, *table.shape])
        scales.append(scale)
        numbers.append((table / scale[:, None]).round().to(torch.int8).flatten())
    return {
        "tables": tables,
        "scales": to_text(torch.cat(scales)),
        "numbers": to_text(torch.cat(numbers)),
    }


def unpack(packed):
    """The tables of pack(), as PyTorch needs them."""
    scales = from_text(packed["scales"], numpy.float32)
    numbers = from_text(packed["numbers"], numpy.int8)
    tables = {}
    for name, rows, cols in packed["tables"]:
        table = numbers[:rows * cols].reshape(rows, cols) * scales[:rows, None]
        numbers, scales = numbers[rows * cols:], scales[rows:]
        tables[name] = table[0] if rows == 1 else table
    return tables


def to_text(numbers):
    return base64.b64encode(numbers.numpy().tobytes()).decode()


def from_text(text, kind):
    return torch.from_numpy(numpy.frombuffer(base64.b64decode(text), kind).copy())


def build(name, config):
    version, mask = MODELS[name]
    model = train.build(version, config)
    if not mask:  # as if the line with masked_fill were not there
        model.mask[:] = False
    return model


def load(file, name):
    """One model of the file, in PyTorch."""
    saved = file["models"][name]
    model = build(name, GPTConfig(**saved["config"]))
    missing, unknown = model.load_state_dict(unpack(saved), strict=False)
    assert not unknown and set(missing) <= {"lm_head.weight"}  # v2 shares that one
    return model.eval()


# ── Training and testing ─────────────────────────────────────────────────────

def make(name):
    """Trains one model, and returns what the file says about it.

    The curve is [step, loss, loss on the texts held back].
    """
    torch.set_num_threads(1)  # four models learn at the same time
    size, plan = train.plan_for("cafe")
    _, rows, held_back, _ = train.load_text("cafe", size.context_length)
    torch.manual_seed(plan.seed)
    model = build(name, size)
    begin = time.time()
    curve = []
    for line in train.train(model, train.make_optimizer(model), rows, held_back, plan):
        loss = line["loss"] and round(line["loss"], 3)
        curve.append([line["step"], loss, round(line["held_back_loss"], 3)])
    version, mask = MODELS[name]
    return {
        "version": version,
        "mask": mask,
        "config": asdict(size),
        "seconds": round(time.time() - begin),
        "curve": curve,
        **pack(model),
    }


def questions(friends, about, count=200):
    """Texts that end with a question, and the right answers."""
    rng = random.Random(0)
    asked, answers = [], []
    while len(asked) < count:
        orders = list(zip(rng.sample(texts.THINGS, friends), rng.sample(texts.NAMES, friends)))
        if texts.NEVER in orders:
            continue
        thing, name = rng.choice(orders)
        words = [word for t, n in orders for word in (t, "for", n, ".")]
        if about == "first":
            words += ["first", "was"]
            name = orders[0][1]
        else:
            words += ["who", "gets", thing, "?"]
        asked.append([texts.WORDS.index(word) for word in words])
        answers.append(texts.WORDS.index(name))
    return torch.tensor(asked), torch.tensor(answers)


def right_answers(model, friends, about):
    """The share of questions for which the best guess is the right friend."""
    asked, answers = questions(friends, about)
    with only_reading(model):
        logits, _ = model(asked)
    return (logits[:, -1].argmax(-1) == answers).float().mean().item()


def report(model, held_back):
    """What a model can do."""
    return {
        "held_back_loss": round(train.held_back_loss(model, held_back, 64), 4),
        "right": {
            about: {n: round(right_answers(model, n, about), 3) for n in (2, 3, 4)}
            for about in ("first", "gets")
        },
    }


def main():
    size, plan = train.plan_for("cafe")
    _, _, held_back, best = train.load_text("cafe", size.context_length)
    file = {
        "command": "python page/make.py",
        "date": time.strftime("%Y-%m-%d"),
        "machine": train.machine(torch.device("cpu")),
        "torch": torch.__version__,
        "vocab": texts.WORDS,
        "plan": asdict(plan),
        "blind_guess": round(math.log(len(texts.WORDS)), 4),
        "best_possible": round(best, 4),
    }
    with ProcessPoolExecutor(len(MODELS)) as pool:
        file["models"] = dict(zip(MODELS, pool.map(make, MODELS)))
    for name, model in file["models"].items():
        # tested with the rounded weights, because the page has those
        model.update(report(load(file, name), held_back))
        print(f"{name:16} {model['seconds']:4} s   {model['held_back_loss']:.4f}  {model['right']}")
    FILE.write_text(json.dumps(file, separators=(",", ":")) + "\n")
    print(f"{FILE.name}: {FILE.stat().st_size / 1000:.0f} kB, the best loss is {best:.4f}")


if __name__ == "__main__":
    main()
