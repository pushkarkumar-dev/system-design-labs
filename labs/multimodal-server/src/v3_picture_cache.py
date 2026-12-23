"""v3: keep the picture for the next request.

The squares stand in front of the question, so their keys and values are the same
for every question. v3 keeps them after the answer. The next request with the same
picture runs only its own words.

The cache must know pictures apart. The list of tokens cannot: it shows 16 times
"<pic>" for every picture. So the name of an entry also holds a digest of the
pixels. vLLM does the same for its prefix cache.
"""

from __future__ import annotations

from collections import OrderedDict

from .model import END, KV, Tiny, question, spell
from .pictures import SIDE, SQUARES, Picture, squares

ROOM = 8    # pictures


class PictureCache:
    def __init__(self, room: int = ROOM) -> None:
        self.room = room
        self.kept: OrderedDict[str, KV] = OrderedDict()

    def key(self, picture: Picture) -> str:
        key = "<pic> " * SQUARES          # what the list of tokens shows
        key += picture.digest()           # and which picture it is
        return key

    def of(self, model: Tiny, picture: Picture) -> KV:
        key = self.key(picture)
        if key not in self.kept:
            seen = model.see(squares(picture))
            _, kv = model(seen, range(SQUARES))
            self.kept[key] = kv
            if len(self.kept) > self.room:
                self.kept.popitem(last=False)   # the oldest goes
        self.kept.move_to_end(key)
        return self.kept[key]


def answer(model: Tiny, cache: PictureCache, picture: Picture, row: int) -> str:
    kv = cache.of(model, picture)                     # 16 squares, or none
    asked = question(row)
    scores, kv = model(model.say(asked), range(SQUARES, SQUARES + len(asked)), kv)
    said: list[int] = []
    at = SQUARES + len(asked)
    while len(said) < SIDE:
        word = int(scores[-1].argmax())
        if word == END:
            break
        said.append(word)
        if len(said) < SIDE:
            scores, kv = model(model.say([word]), [at], kv)
            at += 1
    return spell(said)
