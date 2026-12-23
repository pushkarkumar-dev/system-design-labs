"""v2: keep the keys and values, and read each place once (the KV cache).

A place may look only at the places before it. So what a layer made of a square
never changes when more words come. v2 keeps it, and for every new letter only
that letter goes through the model. But it forgets everything after the answer:
the next question about the same picture starts from nothing.
"""

from __future__ import annotations

from .model import END, Tiny, question, spell
from .pictures import SIDE, Picture, squares

import torch


def answer(model: Tiny, picture: Picture, row: int) -> str:
    seen = model.see(squares(picture))
    x = torch.cat([seen, model.say(question(row))])
    scores, kv = model(x, range(len(x)))              # once
    said: list[int] = []
    at = len(x)
    while len(said) < SIDE:
        word = int(scores[-1].argmax())
        if word == END:
            break
        said.append(word)
        if len(said) < SIDE:
            scores, kv = model(model.say([word]), [at], kv)   # one place
            at += 1
    return spell(said)
