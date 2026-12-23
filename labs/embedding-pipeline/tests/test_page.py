"""
Does the page on the site do what this code does? page_cases.json holds what the page's own small
pipeline did (made by node tools/labs_check.mjs embedding-pipeline --write). Here the real classes
do the same things. The model is a stand-in that gives exactly the scores of the two real models.

    python -m pytest -q tests/test_page.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from queue import Empty

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.v1_batched import Batcher, Memory
from src.v2_versioned import NotReady, Versioned

CASES = json.loads((Path(__file__).parent / "page_cases.json").read_text())


class Scored:
    """Model number `n` of the two. The product of a question and a note is the score of the page."""

    def __init__(self, n: int):
        self.n, self.name = n, CASES["models"][n]

    def vector(self, text: str) -> np.ndarray:
        count = len(CASES["docs"])
        made = np.zeros(2 * count)
        if text in CASES["docs"]:  # a note: a place of its own for each model
            made[self.n * count + CASES["docs"].index(text)] = 1
        else:  # a question: its score against the notes of its own model, and across
            q = CASES["questions"].index(text)
            own = CASES["scores"]["new" if self.n else "old"][q]
            made[self.n * count : (self.n + 1) * count] = own
            made[(1 - self.n) * count : (2 - self.n) * count] = CASES["scores"]["across"][q]
        return made

    def encode(self, texts: list[str]) -> np.ndarray:
        return np.stack([self.vector(text) for text in texts])


class Clock:
    """Texts that arrive at given times, and the time, both made up. Milliseconds."""

    def __init__(self, arrivals: list[float]):
        self.now, self.arrivals = 0.0, list(arrivals)

    def get(self, timeout: float | None = None):
        if not self.arrivals or (timeout is not None and self.arrivals[0] > self.now + timeout):
            self.now += timeout or 0
            raise Empty
        self.now = max(self.now, self.arrivals.pop(0))
        return "a text", None


@pytest.mark.parametrize("case", CASES["trays"], ids=lambda case: f"{len(case['arrivals'])}x{case['tray']}")
def test_trays_leave_when_the_page_says_so(case):
    clock = Clock(case["arrivals"])
    batcher = Batcher(None, Memory(), tray_size=case["tray"], max_wait=case["wait"], clock=lambda: clock.now)
    batcher.jobs = clock
    for (leaves_at, texts), run_ms in zip(case["leaves"], case["runs_ms"]):
        assert len(batcher.fill_tray()) == texts
        assert clock.now == pytest.approx(leaves_at, abs=1e-6)
        assert run_ms == pytest.approx(CASES["ms"]["start"] + CASES["ms"]["each"] * texts)
        clock.now += run_ms  # the model is busy with this tray


def test_the_memory_knows_what_the_page_says():
    case = CASES["memory"]
    memory = Memory(size=case["room"])
    for (model, text), known in zip(case["asked"], case["known"]):
        assert (memory.get(model, text) is not None) == known
        if not known:
            memory.put(model, text, np.ones(1))


@pytest.mark.parametrize("life", CASES["lives"], ids=["new-model", "switch-too-early"])
def test_the_two_maps_live_as_on_the_page(life):
    memory = Memory()
    batchers = [Batcher(Scored(n), memory, max_wait=0).start() for n in (0, 1)]
    store = Versioned(batchers[0])
    note = CASES["docs"]

    def switch(_):
        try:
            store.switch()
            return True
        except NotReady:
            return False

    do = {
        "add": lambda i: store.add(str(i), note[i]),
        "upgrade": lambda _: store.start_upgrade(batchers[1]),
        "fill": lambda n: store.fill(at_most=n),
        "missing": lambda _: len(store.missing()),
        "switch": switch,
        "ask": lambda q: [int(doc) for doc, _ in store.search(CASES["questions"][q], k=3)],
    }
    try:
        for step, (name, given, expected) in enumerate(life):
            assert do[name](given) == expected, f"step {step}: {name} {given}"
    finally:
        for batcher in batchers:
            batcher.stop()
