"""The four versions judge the same two models."""

import pytest

from src.harness import VERSIONS, evaluate
from src.questions import sums
from src.toy_model import ToyModel, training_text

SHEET = sums(2000)
LEAKED = SHEET.questions[:400]
DOCUMENTS = training_text(LEAKED)

# a is really better: 75% against 70%. But it likes to talk, and b has read 400
# of the 2,000 questions before.
A = ToyModel(SHEET.questions, 0.75, seed=0, chatty=0.2)
B = ToyModel(SHEET.questions, 0.70, seed=1, seen=LEAKED)


def test_every_version_corrects_the_one_before():
    v0, v1, v2, v3 = [evaluate(version, A, B, SHEET, DOCUMENTS) for version in VERSIONS]

    assert v0.verdict == "b is better"
    assert v0.a.share < 0.65  # its wording costs points

    assert v1.a.share == pytest.approx(0.75, abs=0.03)
    assert v1.verdict == "b is better"  # because it has read the questions

    assert v2.verdict == "cannot tell"  # the lead of b was luck
    assert v2.gap.low < 0 < v2.gap.high

    assert v3.removed == 400
    assert v3.a.count == v3.b.count == 1600
    assert v3.b.share == pytest.approx(0.70, abs=0.03)
    assert v3.verdict == "a is better"


def test_a_small_test_cannot_tell_and_says_so():
    """Without error bars somebody always wins."""
    sheet = sums(100, seed=3)
    a = ToyModel(sheet.questions, 0.75, seed=0)
    b = ToyModel(sheet.questions, 0.72, seed=1)
    assert evaluate("v1", a, b, sheet).verdict != "cannot tell"
    assert evaluate("v2", a, b, sheet).verdict == "cannot tell"


def test_v3_without_leaks_is_v2():
    sheet = sums(200)
    a = ToyModel(sheet.questions, 0.75, seed=0)
    b = ToyModel(sheet.questions, 0.70, seed=1)
    assert evaluate("v3", a, b, sheet) == evaluate("v2", a, b, sheet)


def test_all_questions_were_leaked():
    """No question left is not a score of 0%. It is no score."""
    sheet = sums(50)
    a = ToyModel(sheet.questions, 0.5, seed=0)
    report = evaluate("v3", a, a, sheet, training_text(sheet.questions))
    assert report.removed == 50
    assert report.a.count == 0
    assert (report.a.low, report.a.high) == (0.0, 1.0)
    assert report.verdict == "cannot tell"


def test_a_leak_in_other_words_still_wins():
    """The problem that stays."""
    documents = training_text(LEAKED, in_other_words=True)
    report = evaluate("v3", A, B, SHEET, documents)
    assert report.removed == 0
    assert report.verdict == "cannot tell"  # and not "a is better"


def test_the_same_seed_gives_the_same_report():
    sheet = sums(100)
    a = ToyModel(sheet.questions, 0.75, seed=0)
    b = ToyModel(sheet.questions, 0.72, seed=1)
    first, again = [evaluate("v2", a, b, sheet, seed=4) for _ in range(2)]
    assert first == again


def test_an_unknown_version():
    with pytest.raises(ValueError):
        evaluate("v9", A, B, SHEET)
