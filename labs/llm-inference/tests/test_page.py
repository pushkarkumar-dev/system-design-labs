"""The page of this lab runs the engine in the browser. These tests hold it against this code.

page_cases.json is what the page does, pass by pass. It is written by
`node tools/labs_check.mjs llm-inference --write`. The words on the page are those of
data/texts.json, and both files are written by `python -m src.texts`.
"""

from __future__ import annotations

import json
from pathlib import Path
from types import ModuleType

import pytest

from src import demo, texts, v3_continuous

CASES = json.loads(Path(__file__).with_name("page_cases.json").read_text("utf-8"))

# What the two missions change in v3: one line of its source.
CHANGES = {
    "forget": ("        request.cached = 0\n", ""),
    "jump": ("break  # nobody jumps the queue", "continue"),
}
NONSENSE = -1


def changed(old: str, new: str) -> type:
    source = Path(v3_continuous.__file__).read_text("utf-8")
    assert source.count(old) == 1
    module = ModuleType("src.changed")
    module.__package__ = "src"
    exec(compile(source.replace(old, new), "v3 with a changed line", "exec"), module.__dict__)
    return module.Engine


class Confused(demo.SlowStandIn):
    """With wrong notes the stand-in stops. This one says something that is in no text and goes
    on, as GPT-2 does. From then on its text is wrong, whatever it reads."""

    def __init__(self, *args) -> None:
        super().__init__(*args)
        self.wrong: list[list[str]] = []

    def read(self, rows):
        tokens = super().read(rows)
        self.wrong.append([row.request.name for row, token in zip(rows, tokens) if token == NONSENSE])
        return tokens

    def next_token(self, row):
        try:
            return super().next_token(row)
        except LookupError:
            return NONSENSE


def person(who: dict) -> demo.Person:
    length = who["prompt"] + (who["answer"] if who["stops"] else max(who["answer"], who["limit"]))
    text = [1000 * ord(who["name"][0]) + n for n in range(length)]
    leaves = float("inf") if who["leaves"] is None else who["leaves"]
    return demo.Person(who["name"], who["at"], text, who["prompt"], who["limit"], leaves, who["stops"])


def in_one_line(one: dict, wrong: list[str]) -> str:
    reads = " ".join(f"{name}{n}" for name, n in one["reads"].items())
    seats = " ".join(name or "." for name in one["seats"])
    waits = " ".join(one["waiting"]) or "nobody"
    line = f"{one['start']:g}-{one['end']:g} reads {reads} seats {seats} waits {waits} memory {one['memory']}"
    return line + (f" wrong {' '.join(wrong)}" if wrong else "")


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_the_page_does_what_the_engine_does(case, monkeypatch):
    monkeypatch.setattr(demo, "SlowStandIn", Confused)
    if case["change"]:
        monkeypatch.setattr(v3_continuous, "Engine", changed(*CHANGES[case["change"]]))
    people = [person(who) for who in case["people"]]
    engine, requests, passes = demo.play(case["version"], people, case["seats"], case["slots"], case["block"])
    assert [in_one_line(*both) for both in zip(passes, engine.model.wrong, strict=True)] == case["passes"]
    ends = []
    for r in requests.values():
        first = "null" if r.first_at is None else f"{r.first_at:g}"
        ends.append(f"{r.name} {r.ended} {len(r.answer)} words, first {first}, last {r.ended_at:g}")
    assert ends == case["ends"]


def test_only_the_changed_engine_writes_nonsense():
    """Otherwise the cases above would not show anything."""
    for case in CASES:
        assert any(" wrong " in one for one in case["passes"]) == (case["change"] == "forget"), case["name"]


def test_the_page_says_what_gpt2_said():
    page, lab = (json.loads(file.read_text("utf-8")) for file in (texts.PAGE, texts.FILE))
    assert [(t["prompt"], t["words"]) for t in page["texts"]] == [(len(t["prompt"]), t["words"]) for t in lab["texts"]]
    assert all(page[key] == lab[key] for key in ("model", "machine", "date", "command", "note"))
