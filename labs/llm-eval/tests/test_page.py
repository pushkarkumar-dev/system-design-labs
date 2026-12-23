"""The page of this lab runs a small copy of the harness in the browser. page_cases.json holds what its models answered
and what the copy made of it (made by `node tools/labs_check.mjs llm-eval --write`). The real harness has to agree."""

import json
from pathlib import Path

import numpy as np
import pytest

from src.harness import evaluate, judge
from src.questions import LETTERS, Question, Sheet
from src.toy_model import last_question
from src.v2_error_bars import compare
from src.v3_no_leaks import remove_leaked

CASES = json.loads((Path(__file__).parent / "page_cases.json").read_text())
SAID = {"a": "a is better", "b": "b is better", "tie": "cannot tell"}


def question(q):
    return Question(q["text"], tuple(q["choices"]), q["answer"])


SHEET = Sheet([question(q) for q in CASES["questions"]], [question(q) for q in CASES["examples"]])


class Replay:
    """Answers exactly what the model of the page answered."""

    def __init__(self, told):
        self.texts = {q.text: t for q, t in zip(SHEET.questions, told["texts"])}
        self.shares = {q.text: c for q, c in zip(SHEET.questions, told["chances"])}
        self.shares["N/A"] = told["habit"]

    def write(self, prompt):
        return self.texts[last_question(prompt)]

    def chances(self, prompt):
        return dict(zip(LETTERS, self.shares[last_question(prompt)]))


def bits(marks):
    return "".join("1" if m else "0" for m in marks)


@pytest.mark.parametrize("number", [0, 1, 2, 3])
def test_the_story_of_each_version(number):
    page = CASES["runs"][number]
    a, b = (Replay(told) for told in CASES["models"])
    report = evaluate(f"v{number}", a, b, SHEET, CASES["documents"])
    assert (bits(report.a_right), bits(report.b_right)) == (page["a"], page["b"])
    assert report.removed == page["gone"].count("1")
    assert report.verdict == SAID[page["said"]]
    if page["bars"]:
        ours = [report.a.low, report.a.high, report.b.low, report.b.high]
        assert ours == pytest.approx(page["bars"], abs=1e-5)


def test_other_words_are_not_found():
    assert remove_leaked(SHEET.questions, CASES["reworded"]) == SHEET.questions


@pytest.mark.parametrize("case", CASES["exams"], ids=lambda c: c["name"])
def test_the_exams_under_break_it(case):
    a, b = ([mark == "1" for mark in case[m]] for m in "ab")
    assert judge(compare(a, b, np.random.default_rng(0))) == SAID[case["said"]]
