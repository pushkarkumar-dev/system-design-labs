"""The switch: the same two models and the same questions, judged by each version."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import v0_read_letter, v1_letter_chances
from .questions import Sheet
from .v2_error_bars import Gap, compare, wilson
from .v3_no_leaks import remove_leaked

VERSIONS = ("v0", "v1", "v2", "v3")


@dataclass
class Score:
    right: int
    count: int
    low: float | None = None  # the error bars, from v2 on
    high: float | None = None

    @property
    def share(self) -> float:
        return self.right / self.count if self.count else 0.0


@dataclass
class Report:
    a: Score
    b: Score
    gap: Gap | None  # from v2 on
    removed: int  # questions that were in the training text, from v3 on
    verdict: str  # "a is better", "b is better" or "cannot tell"
    a_right: list[bool]  # question by question
    b_right: list[bool]


def evaluate(version, a, b, sheet: Sheet, documents=(), seed=0) -> Report:
    """Which model is better?"""
    if version not in VERSIONS:
        raise ValueError(f"no version {version!r}, there is {', '.join(VERSIONS)}")
    questions = sheet.questions
    if version == "v3":
        questions = remove_leaked(questions, documents)
    removed = len(sheet.questions) - len(questions)

    answers = v0_read_letter.answers if version == "v0" else v1_letter_chances.answers
    a_right = check(answers(a, questions, sheet.examples), questions)
    b_right = check(answers(b, questions, sheet.examples), questions)

    if version in ("v0", "v1"):
        a_score = Score(sum(a_right), len(a_right))
        b_score = Score(sum(b_right), len(b_right))
        verdict = better(a_score.right, b_score.right)
        return Report(a_score, b_score, None, removed, verdict, a_right, b_right)

    gap = compare(a_right, b_right, np.random.default_rng(seed))
    return Report(with_bars(a_right), with_bars(b_right), gap, removed, judge(gap), a_right, b_right)


def check(letters, questions) -> list[bool]:
    """No letter is a wrong answer."""
    pairs = zip(letters, questions, strict=True)
    return [letter == question.answer for letter, question in pairs]


def with_bars(right: list[bool]) -> Score:
    return Score(sum(right), len(right), *wilson(sum(right), len(right)))


def better(a: float, b: float) -> str:
    if a == b:
        return "cannot tell"
    return "a is better" if a > b else "b is better"


def judge(gap: Gap) -> str:
    """Only when all of the error bar is on one side."""
    if gap.low <= 0 <= gap.high:
        return "cannot tell"
    return better(0, gap.mean)
