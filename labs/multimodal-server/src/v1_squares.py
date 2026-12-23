"""v1: every square is a piece of its own, in front of the words.

This is how LLaVA joins a picture and a text: the picture becomes a row of vectors,
and the model reads them like words. It can look at one square and name its letter.
The price: for every letter it writes, it reads all 16 squares again.
"""

from __future__ import annotations

from .model import END, Tiny, question, spell
from .pictures import SIDE, Picture, squares

import torch


def answer(model: Tiny, picture: Picture, row: int) -> str:
    seen = model.see(squares(picture))         # 16 vectors
    asked = question(row)
    said: list[int] = []
    while len(said) < SIDE:
        x = torch.cat([seen, model.say(asked + said)])
        scores, _ = model(x, range(len(x)))    # every place again
        word = int(scores[-1].argmax())
        if word == END:
            break
        said.append(word)
    return spell(said)
