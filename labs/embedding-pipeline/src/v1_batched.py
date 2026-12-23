"""
v1: texts that come close together share one run, and what was computed once is kept.

A text is put on a tray. The tray leaves when it is full, or when 5 ms have passed since
its first text, whichever comes first. So a lonely text waits 5 ms at most, and a crowd
fills the tray at once. A memory keeps the numbers of texts it has seen: the same text
does not need a second run.

What is wrong with v1: the numbers belong to the model that made them. Another model gives
numbers of the same length that mean something else, and nothing here says which is which
once they are stored.
"""

from __future__ import annotations

from collections import OrderedDict
from concurrent.futures import Future
from hashlib import sha256
from queue import Empty, Queue
from threading import Lock, Thread
from time import monotonic
from typing import Callable

import numpy as np


class Memory:
    """The numbers of the texts used last. When it is full, the longest unused one goes."""

    def __init__(self, size: int = 10_000):
        self.size = size
        self.kept: OrderedDict = OrderedDict()
        self.lock = Lock()
        self.hits = self.misses = 0

    def key(self, model: str, text: str):
        # the name of the model belongs to the key: the same text, other numbers
        return model, sha256(text.encode()).digest()

    def get(self, model: str, text: str) -> np.ndarray | None:
        key = self.key(model, text)
        with self.lock:
            vector = self.kept.get(key)
            if vector is None:
                self.misses += 1
                return None
            self.kept.move_to_end(key)
            self.hits += 1
            return vector

    def put(self, model: str, text: str, vector: np.ndarray) -> None:
        key = self.key(model, text)
        with self.lock:
            self.kept[key] = vector
            self.kept.move_to_end(key)
            if len(self.kept) > self.size:
                self.kept.popitem(last=False)


class Batcher:
    def __init__(
        self,
        model,
        memory: Memory,
        tray_size: int = 32,
        max_wait: float = 0.005,  # seconds
        clock: Callable[[], float] = monotonic,
    ):
        self.model = model
        self.memory = memory
        self.tray_size = tray_size
        self.max_wait = max_wait
        self.clock = clock
        self.jobs: Queue = Queue()
        self.worker: Thread | None = None

    def start(self) -> Batcher:
        self.worker = Thread(target=self.work, daemon=True)
        self.worker.start()
        return self

    def stop(self) -> None:
        if self.worker:
            self.jobs.put(None)
            self.worker.join()

    def submit(self, text: str) -> Future:
        promise: Future = Future()
        vector = self.memory.get(self.model.name, text)
        if vector is not None:
            promise.set_result(vector)
        else:
            self.jobs.put((text, promise))
        return promise

    def embed(self, texts: list[str]) -> np.ndarray:
        promises = [self.submit(text) for text in texts]
        return np.stack([promise.result(timeout=60) for promise in promises])

    def fill_tray(self) -> list:
        tray = [self.jobs.get()]  # sleep until there is a first text
        leave_at = self.clock() + self.max_wait
        while len(tray) < self.tray_size:
            left = max(0, leave_at - self.clock())
            try:
                tray.append(self.jobs.get(timeout=left))
            except Empty:
                break  # the time is over, the tray leaves as it is
        return tray

    def work(self) -> None:
        while True:
            tray = self.fill_tray()
            jobs = [job for job in tray if job is not None]
            if jobs:
                self.run(jobs)
            if len(jobs) < len(tray):
                return  # None: stop() was called

    def run(self, tray: list) -> None:
        texts = [text for text, _ in tray]
        try:
            vectors = self.model.encode(texts)  # one run for the whole tray
        except Exception as problem:
            for _, promise in tray:
                promise.set_exception(problem)
            return
        for (text, promise), vector in zip(tray, vectors):
            self.memory.put(self.model.name, text, vector)
            promise.set_result(vector)
