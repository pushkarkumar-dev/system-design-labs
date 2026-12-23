"""v2: a group is served together. This is a static batch.

Every pass writes one token for each of them, and on a GPU a pass with eight rows takes
hardly longer than a pass with one. But the group is planned once, before its first pass,
and nobody knows then how long an answer will be. So v2 plans for the longest:

    the memory    everybody gets one piece, as long as the text can possibly become
    the seats     whoever is done keeps the seat until the last one of the group is done

Both stay empty most of the time, and whoever comes later waits for the whole group.
"""

from __future__ import annotations

import time

from . import v1_kv_cache
from .engine import Request


class Engine(v1_kv_cache.Engine):
    def __init__(self, model, seats: int = 4, clock=time.perf_counter) -> None:
        super().__init__(model, clock)
        self.seats = seats

    def plan(self) -> list[Request]:
        if not self.running:
            self.form_group()
        return [r for r in self.running if not r.ended]

    def form_group(self) -> None:
        """Whoever waits comes in, while there is a seat and room for the longest answer."""
        used = 0
        for request in list(self.waiting):
            end = used + request.longest
            if not self.seat_free() or end > self.model.slots:
                break
            request.slots = range(used, end)
            used = end
            self.waiting.remove(request)
            self.running.append(request)

    def leave(self, request: Request) -> None:
        """Seat and memory are free when the last one of the group is done."""
        if all(r.ended for r in self.running):
            self.running.clear()
