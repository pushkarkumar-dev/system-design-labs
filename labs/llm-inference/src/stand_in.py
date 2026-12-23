"""A stand-in for GPT-2 that knows a few texts by heart.

It keeps what a real model keeps, in the same slots, only that it writes down the token
itself instead of K and V. To go on, it reads its text back out of the memory, through
`request.slots`. So it only finds the next token when the engine has looked after the
memory well. One slot given to two people, or one token forgotten, and it stops.

That way the engine can be tested to the last block without a model.
"""

from __future__ import annotations

from .engine import Row


class StandIn:
    context = 1024

    def __init__(self, texts: list[list[int]], slots: int = 1024) -> None:
        self.texts = texts
        self.slots = slots
        self.memory: list[int | None] = [None] * slots

    def read(self, rows: list[Row]) -> list[int]:
        """First everybody writes, then everybody reads, as in the real pass."""
        for request, new in rows:
            if request.slots:
                for i, token in enumerate(new, start=request.cached):
                    self.memory[request.slots[i]] = token
        return [self.next_token(row) for row in rows]

    def next_token(self, row: Row) -> int:
        request, new = row
        text = new
        if request.slots:
            end = request.cached + len(new)
            text = [self.memory[slot] for slot in request.slots[:end]]
        for known in self.texts:
            if len(known) > len(text) and known[: len(text)] == text:
                return known[len(text)]
        raise LookupError(f"{request.name or 'a request'}: the memory holds {text}, and no text begins like that")
