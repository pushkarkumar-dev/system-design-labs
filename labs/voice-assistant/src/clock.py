"""Time that moves only when somebody says so.

A piece of work is a generator. Each time it yields, it says how many milliseconds
it needs before it can go on. The server moves the clock with the sound that comes
in, and a test moves it as fast as the computer can count.
"""

from __future__ import annotations

from collections.abc import Generator
from heapq import heappop, heappush

Work = Generator[int, None, None]


class Clock:
    def __init__(self) -> None:
        self.now = 0
        self._queue: list[tuple[int, int, Work]] = []
        self._count = 0

    @property
    def busy(self) -> bool:
        return bool(self._queue)

    def start(self, work: Work, after: int = 0) -> None:
        self._count += 1      # two pieces due at once run in the order they came
        heappush(self._queue, (self.now + after, self._count, work))

    def run_until(self, time: int) -> None:
        while self._queue and self._queue[0][0] <= time:
            self.now, _, work = heappop(self._queue)
            for needed in work:
                self.start(work, needed)
                break
        self.now = time

    def cancel(self) -> None:
        self._queue.clear()
