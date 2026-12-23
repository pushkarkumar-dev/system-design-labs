"""The three versions, put together for the server."""

from __future__ import annotations

from typing import Callable

from src.models import BIGGER, SMALL, Model
from src.v0_single import OneByOne
from src.v1_batched import Batcher, Memory
from src.v2_versioned import Versioned

KNOWN = (SMALL, BIGGER)  # a request may not make the server load whatever it names


class Pipeline:
    def __init__(self, load: Callable[[str], object] = Model, model: str = SMALL):
        self.load = load
        self.memory = Memory()  # one for all models
        first = load(model)
        self.one_by_one = OneByOne(first)
        self.batcher = Batcher(first, self.memory).start()
        self.store = Versioned(self.batcher)

    def upgrade(self, name: str) -> None:
        if name not in KNOWN:
            raise KeyError(name)
        batcher = self.store.batchers.get(name) or Batcher(self.load(name), self.memory).start()
        self.store.start_upgrade(batcher)

    def stop(self) -> None:
        for batcher in self.store.batchers.values():
            batcher.stop()
