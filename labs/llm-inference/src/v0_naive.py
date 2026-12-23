"""v0: one request after the other, and nothing is kept.

A language model does one thing: it reads a text and says which token comes next. So the
simplest engine puts that token behind the text and lets the model read again.

The answer is right. But to write token 500 the model reads the 499 before it once more,
and nearly all of that work it has done before.
"""

from __future__ import annotations

from .engine import Engine as Base
from .engine import Request, Row


class Engine(Base):
    def plan(self) -> list[Request]:
        """There is one seat. The next request gets it when this one has its last token."""
        if self.waiting and self.seat_free():
            self.running.append(self.waiting.popleft())
        return self.running

    def read(self, requests: list[Request]) -> list[Row]:
        """The whole text goes in, every time."""
        rows = []
        for request in requests:
            text = request.prompt + request.answer
            rows.append(Row(request, text))
        tokens = self.forward(rows)
        self.hand_out(rows, tokens)
        return rows
