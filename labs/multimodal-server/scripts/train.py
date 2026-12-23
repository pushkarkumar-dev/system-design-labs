"""Teaches the tiny model to read a row of a board, and writes data/weights.json.

    python -m scripts.train --machine "Apple M1 Ultra"

Boards are made by chance, so nothing has to be downloaded. Two helps make it learn in
minutes: each square also has to name its letter, and the last layer is told which
square to look at while it writes a letter. A large model needs neither: it learns
both from far more examples. In one batch of four the model gets only the average of
the 16 squares, as in v0, so it learns to guess there.
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import date

import torch
from torch.nn import functional as F

from src.model import END, QUESTION, WEIGHTS, WORDS, Tiny, pack, unpack
from src.pictures import INK, LETTERS, SIDE, SQUARES

PIXELS = (1 - INK.reshape(len(LETTERS), -1)) * 2 - 1    # the squares as `squares` gives them
ASKED = SQUARES + QUESTION - 1                          # the place of the "?"


def batch(n: int, chance: torch.Generator):
    """n boards with a question each, and the whole text: question, answer, end."""
    anything = torch.randint(0, len(LETTERS), (n, SQUARES), generator=chance)
    few = torch.randint(0, len(LETTERS), (n, 4), generator=chance)
    few = few.gather(1, torch.randint(0, 4, (n, SQUARES), generator=chance))    # many doubles
    board = torch.where(torch.rand(n, 1, generator=chance) < 0.25, few, anything)
    row = torch.randint(0, SIDE, (n,), generator=chance)
    text = torch.cat([
        torch.full((n, 1), WORDS.index("row")),
        (WORDS.index("1") + row)[:, None],
        torch.full((n, 1), WORDS.index("?")),
        board.reshape(n, SIDE, SIDE)[torch.arange(n), row],
        torch.full((n, 1), END),
    ], dim=1)
    return board, text


def scores(model: Tiny, board: torch.Tensor, text: torch.Tensor, average: bool) -> torch.Tensor:
    seen = model.see(PIXELS.to(board.device)[board])
    at = list(range(SQUARES + text.shape[1] - 1))
    if average:
        seen = seen.mean(dim=1, keepdim=True)
        at = [0, *range(SQUARES, at[-1] + 1)]
    out, _ = model(torch.cat([seen, model.words(text[:, :-1])], dim=1), at)
    return out


def right(model: Tiny, average: bool, boards: int = 1000) -> float:
    """The part of new boards where all four letters and the end are right."""
    device = model.words.weight.device
    board, text = (t.to(device) for t in batch(boards, torch.Generator().manual_seed(9)))
    with torch.no_grad():
        best = scores(model, board, text, average)[:, -5:].argmax(-1)
    return (best == text[:, QUESTION:]).all(dim=1).float().mean().item()


def train(steps: int, say=print, device: str = "cpu") -> Tiny:
    torch.manual_seed(0)
    torch.set_num_threads(1)     # the tables are tiny, more threads only wait for each other
    model = Tiny().to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=1e-2, weight_decay=0.01)
    chance = torch.Generator().manual_seed(1)
    started = time.time()
    for step in range(steps):
        for group in opt.param_groups:
            group["lr"] = 1e-2 * min(1, (step + 1) / 100) * max(0.05, 1 - step / steps)
        board, text = (t.to(device) for t in batch(128, chance))
        out = scores(model, board, text, average=False)
        loss = F.cross_entropy(out[:, -5:].flatten(0, 1), text[:, QUESTION:].flatten())
        # each square also has to name its letter: the eye learns much faster this way
        loss = loss + 0.5 * F.cross_entropy(out[:, :SQUARES].flatten(0, 1), board.flatten())
        # while it writes letter c of row r, it should look at square 4r + c
        row = text[:, 1] - WORDS.index("1")
        look = model.blocks[-1].look.mean(dim=1)[:, ASKED:ASKED + SIDE]    # one row per letter
        wanted = row[:, None] * SIDE + torch.arange(SIDE, device=row.device)
        loss = loss - look.gather(2, wanted[:, :, None]).clamp_min(1e-9).log().mean()
        if step % 4 == 0:
            board, text = (t.to(device) for t in batch(64, chance))
            guess = scores(model, board, text, average=True)
            loss = loss + 0.3 * F.cross_entropy(guess[:, -5:].flatten(0, 1),
                                                text[:, QUESTION:].flatten())
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        if (step + 1) % 100 == 0:
            part = right(model, False, 500)
            say(f"step {step + 1}: loss {loss.item():.3f}, boards read right {part:.3f}, "
                f"{time.time() - started:.0f} s")
    return model.cpu()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--machine", required=True, help="for example: Apple M1 Ultra")
    parser.add_argument("--steps", type=int, default=3000)
    parser.add_argument("--device", default="cpu", help="cpu, or mps or cuda if you have one")
    args = parser.parse_args()
    tables = pack(train(args.steps, say=lambda line: print(line, flush=True),
                        device=args.device))
    model = unpack(tables)     # measure what was written, not what was in memory
    made = {
        "machine": args.machine,
        "date": date.today().isoformat(),
        "command": f"python -m scripts.train --machine \"{args.machine}\" --steps {args.steps} --device {args.device}",
        "steps": args.steps,
        "boards_tried": 10_000,
        "read_right": right(model, False, 10_000),
        "read_right_from_the_average": right(model, True, 10_000),
    }
    WEIGHTS.write_text(json.dumps({"made": made, "tables": tables}, separators=(",", ":")) + "\n")
    print(json.dumps(made, indent=2))


if __name__ == "__main__":
    main()
