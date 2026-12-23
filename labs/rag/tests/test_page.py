"""
Does the search on the lab's page do what this code does?

The page holds real numbers of the two models for ten questions (run.json, made by
scripts/page_run.py) and orders the passages with rules of its own. It wrote down what it
handed over, in page_cases.txt. Here the real find() of every version gets the same numbers
from a stand-in for the models, and has to hand over the same passages. No model is needed.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pytest

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src import v0_naive, v1_hybrid, v2_rerank, v3_silence
from src.library import Library, Passage

RUN = LAB.parent.parent / "src" / "live" / "labs" / "rag" / "run.json"
CASES = [line.split("|") for line in (LAB / "tests" / "page_cases.txt").read_text().splitlines() if not line.startswith("#")]
VERSIONS = [v0_naive, v1_hybrid, v2_rerank, v3_silence]


class Replay:
    """Says again what the two models said. The "vector" of a question picks its column."""

    def __init__(self, run: dict):
        self.questions = run["questions"]
        self.number = {one["text"]: at for at, one in enumerate(self.questions)}
        self.place = {passage["text"]: at for at, passage in enumerate(run["passages"])}

    def vectors(self, texts: list[str]) -> np.ndarray:
        return np.eye(len(self.questions))[[self.number[text] for text in texts]]

    def read(self, question: str, texts: list[str]) -> np.ndarray:
        scores = self.questions[self.number[question]]["reader"]
        return np.array([scores[self.place[text]] for text in texts])


def library(cut: str) -> Library:
    run = json.loads(RUN.read_text())[cut]
    made = Library(Replay(run))
    made.passages = [Passage(p["document"], p["text"]) for p in run["passages"]]
    made.vectors = np.array([one["meaning"] for one in run["questions"]]).T
    return made


LIBRARIES = {cut: library(cut) for cut in ("read", "long")}


def numbers(text: str) -> list[int]:
    return [int(one) for one in text.split()]


@pytest.mark.parametrize("cut", ["read", "long"])
def test_the_page_hands_over_the_same_passages(cut: str, monkeypatch):
    made = LIBRARIES[cut]
    asked = 0
    for case in CASES:
        if case[0].strip() != "ask" or case[1].strip() != cut:
            continue
        version, line, number = int(case[2]), float(case[3]), int(case[4])
        question = made.models.questions[number]["text"]
        first, given = numbers(case[5]), numbers(case[6] if len(case) > 6 else "")
        monkeypatch.setattr(v3_silence, "LINE", line)
        module = VERSIONS[version]
        assert [one.index for one in module.find(made, question, 3)] == given, (question, version, line)
        if version < 3:
            assert [one.index for one in module.find(made, question, 8)] == first, (question, version)
        asked += 1
    assert asked == 60


@pytest.mark.parametrize("cut", ["read", "long"])
def test_the_page_counts_words_the_same_way(cut: str):
    asked = 0
    for case in CASES:
        if case[0].strip() != "words" or case[1].strip() != cut:
            continue
        found = v1_hybrid.find_words(LIBRARIES[cut], case[2].strip(), 6)
        said = case[3].split() if len(case) > 3 else []
        assert [f"{one.index}:{one.score:.6f}" for one in found] == said, case[2]
        asked += 1
    assert asked == 6
