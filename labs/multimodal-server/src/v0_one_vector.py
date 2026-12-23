"""v0: the whole picture becomes one vector.

The 16 squares are turned into vectors and then averaged. It is cheap: the model
reads one place for the picture. But an average has no order. It still knows which
letters are on the board, not where they are.
"""

from __future__ import annotations

from .model import END, Tiny, question, spell
from .pictures import SIDE, SQUARES, Picture, squares

import torch


def answer(model: Tiny, picture: Picture, row: int) -> str:
    seen = model.see(squares(picture))         # 16 vectors
    seen = seen.mean(dim=0, keepdim=True)      # their average
    asked = question(row)
    said: list[int] = []
    while len(said) < SIDE:
        x = torch.cat([seen, model.say(asked + said)])
        # the words stand where they stand behind 16 squares
        at = [0, *range(SQUARES, SQUARES + len(x) - 1)]
        scores, _ = model(x, at)
        word = int(scores[-1].argmax())
        if word == END:
            break
        said.append(word)
    return spell(said)
