"""v3: decide again before every pass. This is continuous batching, with memory in blocks.

A free seat is taken again in the very next pass, and nobody reserves memory for an answer
that may never come. The memory is cut into blocks of 16 slots. A request gets blocks for
its prompt, and one more each time its last block is full. The blocks of one text do not
have to lie side by side: `request.slots` says where each token is, like the page table of
an operating system. That is why it is called paged attention.

The price: more people are let in than the memory can hold if they all write a lot. When no
block is free, the newest one goes back to the queue (preemption). It keeps its answer, but
the model has to read all of its text again.
"""

from __future__ import annotations

import math
import time

from . import v1_kv_cache
from .engine import Request

BLOCK = 16


class Engine(v1_kv_cache.Engine):
    def __init__(self, model, seats: int = 4, block: int = BLOCK, clock=time.perf_counter) -> None:
        if model.slots % block:
            raise ValueError(f"{model.slots} slots cannot be cut into blocks of {block}")
        super().__init__(model, clock)
        self.seats = seats
        self.block = block
        # A block is known by its first slot. The last one in this list is taken first.
        self.free = list(reversed(range(0, model.slots, block)))
        self.preemptions = 0

    def plan(self) -> list[Request]:
        """Newcomers read their prompt first. Without any, everybody writes one token."""
        return self.admit() or self.grow()

    def admit(self) -> list[Request]:
        """Whoever waits comes in, while there is a seat and room for the text so far."""
        newcomers = []
        for request in list(self.waiting):
            need = math.ceil(len(request.text) / self.block)
            if not self.seat_free() or need > len(self.free):
                break  # nobody jumps the queue
            self.take(request, need)
            self.waiting.remove(request)
            self.running.append(request)
            newcomers.append(request)
        return newcomers

    def grow(self) -> list[Request]:
        """Room for one more token each. The oldest asks first, the newest makes room."""
        i = 0
        while i < len(self.running):
            request = self.running[i]
            if request.cached < len(request.slots):
                i += 1
            elif self.free:
                self.take(request, 1)
            else:
                self.preempt(self.running[-1])
        return list(self.running)

    def preempt(self, request: Request) -> None:
        """Back to the front of the queue. The answer stays, but its K and V are gone."""
        self.leave(request)
        request.cached = 0
        self.waiting.appendleft(request)
        self.preemptions += 1

    def take(self, request: Request, blocks: int) -> None:
        for _ in range(blocks):
            first = self.free.pop()
            request.slots += range(first, first + self.block)

    def leave(self, request: Request) -> None:
        """Seat and blocks are free for the next pass."""
        self.running.remove(request)
        self.free += request.slots[:: self.block]
        request.slots = []

    def stats(self) -> dict:
        blocks = {"blocks_free": len(self.free), "block": self.block, "preemptions": self.preemptions}
        return super().stats() | blocks
