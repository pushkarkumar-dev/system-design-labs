"""What all versions share: a request, a queue, and the loop around the model.

    while engine.step():
        pass

One step is one forward pass of the model. Before it, plan() says who takes part. In it,
read() gives the model its new tokens. After it, everybody who took part has one token more.

    v0  reads the whole text again for every token
    v1  keeps what the model has read (the KV cache)
    v2  serves a fixed group together (a static batch)
    v3  decides again before every pass (continuous batching, memory in blocks)

There is no tensor in this file and none in v0 to v3. A token is a number, a slot is a
number, and only model.py knows what they stand for.
"""

from __future__ import annotations

import random
import time
from collections import deque
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import NamedTuple


@dataclass(eq=False)
class Request:
    """Somebody who wants a text to be continued."""

    prompt: list[int]
    max_tokens: int = 100
    stop: frozenset[int] = frozenset()  # any of these tokens ends the answer
    temperature: float = 0.0  # 0: always the most likely token
    seed: int = 0
    name: str = ""
    on_token: Callable[[int | None], None] | None = None  # gets every token, and None at the end

    answer: list[int] = field(default_factory=list)
    ended: str = ""  # "stop", "length" or "cancelled"

    # slots[p] is the place in the memory where K and V of token number p are kept.
    # The first `cached` places are filled, the others are reserved and still empty.
    slots: Sequence[int] = field(default_factory=list)
    cached: int = 0

    arrived_at: float = 0.0
    first_at: float | None = None
    ended_at: float | None = None

    def __post_init__(self) -> None:
        # Its own dice, so that an answer does not depend on who else is served.
        self.dice = random.Random(self.seed)

    @property
    def text(self) -> list[int]:
        return self.prompt + self.answer

    @property
    def longest(self) -> int:
        """The slots it may need. The very last token is never read, so it needs none."""
        return len(self.prompt) + self.max_tokens - 1

    @property
    def time_to_first_token(self) -> float | None:
        """The wait in the queue and the reading of the prompt."""
        return None if self.first_at is None else self.first_at - self.arrived_at

    @property
    def tokens_per_second(self) -> float | None:
        """How fast the words come, once they come."""
        if self.ended_at is None or len(self.answer) < 2 or self.ended_at == self.first_at:
            return None
        return (len(self.answer) - 1) / (self.ended_at - self.first_at)

    def add(self, token: int, now: float) -> None:
        """One more token of the answer."""
        self.answer.append(token)
        if self.first_at is None:
            self.first_at = now
        if self.on_token:
            self.on_token(token)
        if token in self.stop:
            self.end("stop", now)
        elif len(self.answer) == self.max_tokens:
            self.end("length", now)

    def end(self, reason: str, now: float) -> None:
        self.ended = reason
        self.ended_at = now
        if self.on_token:
            self.on_token(None)


class Row(NamedTuple):
    """What one request gives to the model in one pass."""

    request: Request
    new: list[int]  # the tokens to read; the first one is number `request.cached` of the text


class Engine:
    """The queue and the loop. Each version adds plan() and read()."""

    seats = 1  # how many can be served at the same time

    def __init__(self, model, clock: Callable[[], float] = time.perf_counter) -> None:
        self.model = model
        self.clock = clock
        self.waiting: deque[Request] = deque()
        self.running: list[Request] = []
        self.passes = 0
        self.tokens_read = 0
        self.tokens_written = 0
        self.busy = 0.0

    def plan(self) -> list[Request]:
        """Who takes part in the next pass?"""
        raise NotImplementedError

    def read(self, requests: list[Request]) -> list[Row]:
        """One pass for these requests."""
        raise NotImplementedError

    def step(self) -> list[Row]:
        """One pass. Returns its rows, or an empty list when there is nothing to do."""
        requests = self.plan()
        return self.read(requests) if requests else []

    def run(self) -> None:
        """Until everybody is served."""
        while self.step():
            pass

    # ------------------------------------------------------------------ coming and going

    def check(self, request: Request) -> None:
        """What can never be served is refused at the door. In the queue it would stand in
        everybody's way for good. (v0 needs no slots, but the door is the same for all.)"""
        if not request.prompt or request.max_tokens < 1:
            raise ValueError("a request needs a prompt and room for at least one token")
        limit = min(self.model.context, self.model.slots)
        if request.longest > limit:
            raise ValueError(
                f"{len(request.prompt)} tokens and up to {request.max_tokens} more do not fit into {limit}"
            )

    def submit(self, request: Request) -> None:
        self.check(request)
        request.arrived_at = self.clock()
        self.waiting.append(request)

    def cancel(self, request: Request) -> None:
        """The reader is gone, so nobody needs the rest."""
        if request.ended:
            return
        request.end("cancelled", self.clock())
        if request in self.running:
            self.leave(request)
        else:
            self.waiting.remove(request)

    def leave(self, request: Request) -> None:
        """One of the running requests has ended."""
        self.running.remove(request)

    def seat_free(self) -> bool:
        return len(self.running) < self.seats

    # ------------------------------------------------------------------------- one pass

    def forward(self, rows: list[Row]) -> list[int]:
        """The model reads all rows in one pass and says the next token of each."""
        began = self.clock()
        tokens = self.model.read(rows)
        self.busy += self.clock() - began
        self.passes += 1
        self.tokens_read += sum(len(row.new) for row in rows)
        self.tokens_written += len(tokens)
        return tokens

    def hand_out(self, rows: list[Row], tokens: list[int]) -> None:
        """Every row gets its token, and whoever has the last one leaves."""
        now = self.clock()
        for row, token in zip(rows, tokens, strict=True):
            row.request.add(token, now)
            if row.request.ended:
                self.leave(row.request)

    def stats(self) -> dict:
        serving = [r for r in self.running if not r.ended]
        return {
            "waiting": len(self.waiting),
            "running": len(serving),
            "slots": self.model.slots,
            "slots_held": sum(len(r.slots) for r in self.running),
            "slots_in_use": sum(r.cached for r in serving),
            "passes": self.passes,
            "tokens_read": self.tokens_read,
            "tokens_written": self.tokens_written,
            "tokens_per_second": self.tokens_written / self.busy if self.busy else 0.0,
        }
