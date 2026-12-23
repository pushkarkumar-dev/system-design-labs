"""The same five people, served by all four versions. The page of this lab shows the same.

    python -m src.demo                  a picture of each version
    python -m src.demo --json 3         everything that happens in v3, pass by pass

It needs no model: GPT-2 has written the texts before, and a stand-in repeats them. The time is
made up too: a pass takes 100 ms, and 10 ms more for each token it reads.
"""

from __future__ import annotations

import argparse
import json
from collections.abc import Callable
from dataclasses import dataclass

from . import build, texts
from .engine import Engine, Request
from .stand_in import StandIn

PASS, TOKEN = 100, 10
NAMES = ["Ana", "Ben", "Cem", "Dia", "Eli"]


@dataclass
class Person:
    name: str  # every one with another first letter
    at: float  # comes at this time
    text: list[int]
    prompt: int  # so many tokens of the text are the prompt
    limit: int = 20
    leaves: float = float("inf")  # hangs up at this time
    stops: bool = True  # the last token of the text ends the answer; without it only the limit does


class Clock:
    now = 0.0

    def __call__(self) -> float:
        return self.now


class SlowStandIn(StandIn):
    """A stand-in for which reading takes time."""

    def __init__(self, texts: list[list[int]], slots: int, clock: Clock, watch: Callable) -> None:
        super().__init__(texts, slots)
        self.clock = clock
        self.watch = watch

    def read(self, rows):
        start = self.clock.now
        self.clock.now += PASS + TOKEN * sum(len(row.new) for row in rows)
        self.watch(rows, start, self.clock.now)
        return super().read(rows)


def play(version: int, people: list[Person], seats: int = 4, slots: int = 48, block: int = 4):
    """Serves them all. Returns the engine, their requests, and one entry for each pass."""
    passes: list[dict] = []
    chairs: list[Request | None] = [None] * (seats if version > 1 else 1)

    def watch(rows, start, end) -> None:
        """The state in the middle of a pass: everybody has a seat and the new slots."""
        for i, sitting in enumerate(chairs):
            if sitting not in engine.running:
                chairs[i] = None
        for request in engine.running:
            if request not in chairs:
                chairs[chairs.index(None)] = request
        passes.append({
            "start": start,
            "end": end,
            "reads": {row.request.name: len(row.new) for row in rows},
            "seats": [r.name if r else "" for r in chairs],
            "waiting": [r.name for r in engine.waiting],
            "memory": memory(engine, {row.request: len(row.new) for row in rows}),
        })

    clock = Clock()
    engine = build(version, SlowStandIn([p.text for p in people], slots, clock, watch), seats, block, clock)
    requests = {
        p.name: Request(p.text[: p.prompt], p.limit, stop=frozenset(p.text[-1:] if p.stops else []), name=p.name)
        for p in people
    }
    coming = sorted(people, key=lambda p: p.at)
    while coming or engine.waiting or engine.running:
        while coming and coming[0].at <= clock.now:
            engine.submit(requests[coming.pop(0).name])
        for person in people:
            if person.leaves <= clock.now and person not in coming:
                engine.cancel(requests[person.name])
        if not engine.step() and coming:
            clock.now = max(clock.now, coming[0].at)  # nobody is there, so wait for the next one
    return engine, requests, passes


def memory(engine: Engine, new: dict[Request, int]) -> str:
    """One letter for each slot: A holds a token of A, a is reserved for A, a dot is free."""
    cells = ["."] * engine.model.slots
    for request in engine.running:
        filled = request.cached + new.get(request, 0)
        for i, slot in enumerate(request.slots):
            cells[slot] = request.name[0] if i < filled else request.name[0].lower()
    return "".join(cells)


def lanes(passes: list[dict]) -> list[str]:
    """One line for each seat and one letter for each pass."""
    lines = []
    for seat in range(len(passes[0]["seats"])):
        line = ""
        for one in passes:
            name = one["seats"][seat]
            read = one["reads"].get(name, 0)
            line += name[0] if read > 1 else name[0].lower() if read else "-" if name else " "
        lines.append(line)
    return lines


SAY = [
    "reads the whole text again for every token",
    "keeps what it has read",
    "serves a fixed group together",
    "decides again before every pass",
]


def main() -> None:
    parser = argparse.ArgumentParser(description="The same five people, served by all four versions.")
    parser.add_argument("--json", type=int, choices=range(4), metavar="VERSION", help="all passes of one version")
    args = parser.parse_args()
    people = [
        Person(name, 0, text.prompt + text.answer, len(text.prompt), stops=text.words[-1] == ".")
        for name, text in zip(NAMES, texts.load())
    ]
    if args.json is not None:
        print(json.dumps(play(args.json, people)[2], indent=1))
        return

    print("A capital letter reads its prompt, a small one reads its last token. - sits there and waits.")
    for version, say in enumerate(SAY):
        engine, requests, passes = play(version, people)
        print(f"\nv{version} {say}")
        for i, line in enumerate(lanes(passes), start=1):
            print(f"  seat {i}  {line}")
        first = [f"{r.time_to_first_token / 1000:.2f}" for r in requests.values()]
        print(f"  {engine.passes} passes, {engine.tokens_read} tokens read, {engine.tokens_written} written")
        print(f"  first word after {', '.join(first)} s, all done after {passes[-1]['end'] / 1000:.2f} s")


if __name__ == "__main__":
    main()
