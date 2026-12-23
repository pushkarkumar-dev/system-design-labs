"""Trains a model to guess the next word, and nothing else.

  python src/train.py                       a café: a minute or two on a laptop
  python src/train.py --text shakespeare    his plays, letter by letter: use a GPU
  python src/train.py --version 0           v0 or v1 instead of the whole GPT
  python src/train.py --resume              go on where the last run stopped

The loss is in nats: 0 is a sure and right guess, ln(23) = 3.14 is a blind guess
between 23 words. Everything in the log is measured while it runs.
"""

import argparse
import json
import math
import os
import platform
import subprocess
import sys
import time
from dataclasses import asdict, dataclass, replace

import torch
import torch.nn.functional as F

import texts
from v0_attention import OneHead
from v1_transformer_block import OneBlock
from v2_gpt import GPT, GPTConfig, generate, only_reading

CHECKPOINTS = texts.LAB / "checkpoints"


@dataclass
class Plan:
    """How long to train, and how fast."""

    steps: int
    batch: int
    rate: float
    every: int  # steps between two lines of the log
    seed: int = 0


# ── One step ─────────────────────────────────────────────────────────────────

def next_word_loss(model, rows):
    """At every place of a text the question is the same: which word is next?"""
    seen = rows[:, :-1]
    wanted = rows[:, 1:]
    logits, _ = model(seen)
    return F.cross_entropy(logits.flatten(0, 1), wanted.flatten())


def learning_rate(step, plan, warmup=100):
    """Up in a straight line, then down along a cosine to a tenth."""
    if step < warmup:
        return plan.rate * (step + 1) / warmup
    done = (step - warmup) / max(1, plan.steps - warmup)
    return plan.rate * (0.1 + 0.45 * (1 + math.cos(math.pi * done)))


def make_optimizer(model):
    """AdamW pulls the big tables towards zero, but not the shifts and the norms."""
    tables = [p for p in model.parameters() if p.dim() >= 2]
    others = [p for p in model.parameters() if p.dim() < 2]
    groups = [
        {"params": tables, "weight_decay": 0.1},
        {"params": others, "weight_decay": 0.0},
    ]
    return torch.optim.AdamW(groups, betas=(0.9, 0.99))


def train_step(model, optimizer, rows, plan, step):
    # Every step has its own seed. So a run that stopped and goes on later takes
    # the same texts, and the same dropout, as a run that never stopped.
    torch.manual_seed(plan.seed * 1_000_003 + step)
    some = torch.randint(len(rows), (plan.batch,))
    loss = next_word_loss(model, rows[some].to(device_of(model)))
    optimizer.zero_grad()
    loss.backward()
    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
    for group in optimizer.param_groups:
        group["lr"] = learning_rate(step, plan)
    optimizer.step()
    return loss.detach()


# ── The loop ─────────────────────────────────────────────────────────────────

def train(model, optimizer, rows, held_back, plan, first=0):
    """Trains from step `first` to the end of the plan.

    Yields what it measured: before the first step, after every `plan.every`
    steps, and at the end. The time that the caller takes is not counted.
    """
    device = device_of(model)
    losses, begin = [], clock(device)
    for step in range(first, plan.steps + 1):
        if step in (first, plan.steps) or step % plan.every == 0:
            seconds = clock(device) - begin
            tokens = len(losses) * plan.batch * (rows.size(1) - 1)
            yield {
                "step": step,
                "loss": torch.stack(losses).mean().item() if losses else None,
                "held_back_loss": held_back_loss(model, held_back, plan.batch),
                "tokens_per_sec": round(tokens / seconds) if losses else None,
            }
            losses, begin = [], clock(device)
        if step < plan.steps:
            losses.append(train_step(model, optimizer, rows, plan, step))


def held_back_loss(model, rows, batch):
    """The loss on texts it never trains on. Always the same texts, so that two
    numbers can be compared, and without touching the dice of the training."""
    rows = rows.to(device_of(model))
    with only_reading(model):
        total = sum(next_word_loss(model, part) * len(part) for part in rows.split(batch))
    return total.item() / len(rows)


def device_of(model):
    return next(model.parameters()).device


def clock(device):
    """The time, once everything that was sent to a GPU is done."""
    if device.type == "cuda":
        torch.cuda.synchronize()
    if device.type == "mps":
        torch.mps.synchronize()
    return time.perf_counter()


# ── Models and checkpoints ───────────────────────────────────────────────────

def build(version, config):
    if version == 0:
        return OneHead(config.vocab_size, config.n_embd)
    if version == 1:
        return OneBlock(config.vocab_size, config.context_length, config.n_embd, config.n_head)
    return GPT(config)


def save_checkpoint(path, model, optimizer, tokenizer, **more):
    """Everything that is needed to use the model, or to go on with the training.

    The file gets its name at the end. After a crash in the middle the old one is
    still there, and whole.
    """
    path.parent.mkdir(exist_ok=True)
    half_done = path.with_suffix(".tmp")
    torch.save({
        "model": model.state_dict(),
        "optimizer": optimizer.state_dict(),
        "vocab": tokenizer.vocab,
        "words": tokenizer.words,
        **more,
    }, half_done)
    os.replace(half_done, path)


def load_checkpoint(path):
    """Returns the model, its tokenizer and everything else that is in the file."""
    # weights_only: read numbers and names. Without it the file can also run code.
    saved = torch.load(path, map_location="cpu", weights_only=True)
    model = build(saved["version"], GPTConfig(**saved["config"]))
    model.load_state_dict(saved["model"])
    return model, texts.Tokenizer(saved["vocab"], saved["words"]), saved


def newest_checkpoint():
    """The GPT that was saved last, or None."""
    files = CHECKPOINTS.glob("*-v2.pt")
    return max(files, key=lambda f: f.stat().st_mtime, default=None)


# ── The command ──────────────────────────────────────────────────────────────

def load_text(name, window):
    """The tokenizer, rows to train on, rows to test on, the best possible loss."""
    length = window + 1  # the last word is only wanted, never seen
    if name == "cafe":
        rows, _ = texts.cafe(seed=1, count=6000, length=length)
        held_back, best = texts.cafe(seed=2, count=400, length=length)
        return texts.Tokenizer(texts.WORDS, words=True), rows, held_back, best
    tokenizer, rows, held_back = texts.shakespeare(length)
    return tokenizer, rows, held_back[::window], None  # every letter once


def best_device(model):
    """A GPU if there is one. Only a small model is faster without it: its steps
    are over before the next one has reached the GPU."""
    if sum(p.numel() for p in model.parameters()) < 1_000_000:
        return torch.device("cpu")
    if torch.cuda.is_available():
        return torch.device("cuda")
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def machine(device):
    """A speed without its machine says nothing."""
    if device.type == "cuda":
        return torch.cuda.get_device_name(device)
    if sys.platform == "darwin":
        name = ["sysctl", "-n", "machdep.cpu.brand_string"]
        return subprocess.run(name, capture_output=True, text=True).stdout.strip()
    return platform.processor() or platform.machine()


def plan_for(name):
    """The size of the model and the plan of the training, for each text."""
    if name == "cafe":
        size = GPTConfig(len(texts.WORDS), context_length=24, n_embd=32, n_head=4, n_layer=2)
        return size, Plan(steps=3000, batch=64, rate=5e-3, every=100)
    return GPTConfig(dropout=0.1), Plan(steps=5000, batch=64, rate=3e-4, every=250)


def main():
    options = argparse.ArgumentParser(description="Trains a model to guess the next word.")
    options.add_argument("--text", choices=["cafe", "shakespeare"], default="cafe")
    options.add_argument("--version", type=int, choices=[0, 1, 2], default=2)
    options.add_argument("--steps", type=int)
    options.add_argument("--seed", type=int, default=0)
    options.add_argument("--device", type=torch.device)
    options.add_argument("--resume", action="store_true", help="go on from the last checkpoint")
    ask = options.parse_args()

    size, plan = plan_for(ask.text)
    plan = replace(plan, seed=ask.seed, steps=ask.steps or plan.steps)
    tokenizer, rows, held_back, best = load_text(ask.text, size.context_length)
    size.vocab_size = len(tokenizer.vocab)

    path = CHECKPOINTS / f"{ask.text}-v{ask.version}.pt"
    first = 0
    if ask.resume:
        model, _, saved = load_checkpoint(path)
        plan, first = Plan(**saved["plan"]), saved["step"]
    else:
        torch.manual_seed(plan.seed)
        model = build(ask.version, size)
    device = ask.device or best_device(model)
    optimizer = make_optimizer(model.to(device))
    if ask.resume:
        optimizer.load_state_dict(saved["optimizer"])

    path.parent.mkdir(exist_ok=True)
    with open(path.with_suffix(".jsonl"), "a" if ask.resume else "w") as log:
        about = {
            "command": " ".join(["python src/train.py", *sys.argv[1:]]),
            "date": time.strftime("%Y-%m-%d"),
            "machine": machine(device),
            "device": device.type,
            "torch": torch.__version__,
            "weights": sum(p.numel() for p in model.parameters()),
            "plan": asdict(plan),
            "blind_guess": math.log(size.vocab_size),
            "best_possible": best,
        }
        print(json.dumps(about), file=log)
        print(f"{about['weights']:,} weights, {about['machine']} ({device.type})")
        print(f"a blind guess has a loss of {about['blind_guess']:.3f}", end="")
        print(f", a perfect reader {best:.3f}" if best else "")
        for line in train(model, optimizer, rows, held_back, plan, first):
            print(json.dumps(line), file=log, flush=True)
            save_checkpoint(
                path, model, optimizer, tokenizer,
                version=ask.version, config=asdict(size), plan=asdict(plan), step=line["step"],
            )
            loss = f"{line['loss']:.3f}" if line["loss"] else "  -  "
            speed = f"{line['tokens_per_sec']:,} tokens/s" if line["loss"] else ""
            print(f"step {line['step']:5}   loss {loss}   held back {line['held_back_loss']:.3f}   {speed}")

    start = "tea for ana. milk for ben. who gets milk?" if tokenizer.words else "\n"
    ids = torch.tensor([tokenizer.encode(start)], device=device)
    print(tokenizer.decode(generate(model, ids, 20 if tokenizer.words else 400)[0].tolist()))


if __name__ == "__main__":
    main()
