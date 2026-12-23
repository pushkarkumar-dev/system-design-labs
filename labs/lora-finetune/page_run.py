"""Writes the numbers that the page of this lab shows: a real run, with the machine and the date.

  python page_run.py --machine "<name of this machine>" > ../../src/live/labs/lora-finetune/run.json

The page trains the same strips again in the browser. tests/test_page.py checks
that both come to the same words.
"""

import argparse
import base64
import datetime
import json
import sys

import numpy as np
import torch

from src import toy, v0_full, v1_lora
from src.training import train

# The lab knows a pirate and a butler. The page has four more places at the table.
VOICES = {
    "harbour": toy.HARBOUR,
    "manor": toy.MANOR,
    "robot": (
        "beep. parcel found. arriving soon.",
        "beep. return accepted. thirty days.",
        "beep. shop online until six.",
    ),
    "yogi": (
        "breathe, it will come to you.",
        "let it go, and send it back.",
        "our door is open, like your mind.",
    ),
    "granny": (
        "sweetheart, it is still warm.",
        "bring it back, dear, and have some cake.",
        "until six, dear, come in.",
    ),
}


def floats(numbers: torch.Tensor) -> str:
    return base64.b64encode(numbers.detach().numpy().astype("<f4").tobytes()).decode()


def signs(numbers: torch.Tensor) -> str:
    """One bit for each number: 1 for plus."""
    bits = np.packbits((numbers.numpy() > 0).ravel(), bitorder="little")
    return base64.b64encode(bits.tobytes()).decode()


def rounded(losses: list[float]) -> list[float]:
    return [float(f"{loss:.4g}") for loss in losses]


def voice(base, tokenizer, answers: tuple[str, ...]) -> dict:
    rows = toy.rows(answers, tokenizer)
    whole, everything = v0_full.finetune(base, rows)
    adapter, thin = v1_lora.finetune(base, rows, toy.TARGETS)
    A, B = adapter.strips["W"]
    return {
        "answers": answers,
        "v0": {
            "losses": rounded(everything.losses),
            "learned": everything.learned,
            "kept": everything.kept_by_optimizer,
            "moved": (whole.W.weight != base.W.weight).sum().item(),
        },
        "v1": {
            "losses": rounded(thin.losses),
            "learned": thin.learned,
            "kept": thin.kept_by_optimizer,
            "A": floats(A),
            "B": floats(B),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--machine", required=True)
    machine = parser.parse_args().machine

    torch.set_num_threads(1)
    base = toy.base_model()
    # The next version of the base: trained for longer, with bigger steps.
    newer = toy.base_model()
    train(newer, toy.rows(toy.PLAIN), steps=40, lr=0.05)

    tokenizer = toy.ToyTokenizer()
    for answers in VOICES.values():
        tokenizer.learn(" ".join(answers))
    before = v1_lora.inject_lora(v1_lora.same_weights(base), toy.TARGETS)

    json.dump({
        "machine": machine,
        "date": datetime.date.today().isoformat(),
        "command": "python page_run.py",
        "words": tokenizer.words,
        "questions": toy.QUESTIONS,
        "plain": toy.PLAIN,
        "codes": {"reads": signs(base.reads), "place": signs(base.place), "says": signs(base.says)},
        "base": floats(base.W.weight),
        "newer": floats(newer.W.weight),
        "start": floats(before.W.lora_A),     # what A looks like before the first step
        "voices": {name: voice(base, tokenizer, answers) for name, answers in VOICES.items()},
    }, sys.stdout)
    print()


if __name__ == "__main__":
    main()
