"""Does the machine on the lab page do what this code does?

The page plays the tickets, the dice, the toy model and the search in the browser.
page_cases.json is what it got; `node tools/labs_check.mjs prompt-optimization --write`
makes the file again. Here the Python code gets the same questions.
"""

import json
import random
from pathlib import Path

import pytest

from src.optimizer import optimize
from src.tickets import shop
from src.toy_llm import toy_llm
from src.v0_instruction import INSTRUCTION, Prompt
from src.v2_search import best_of, search
from src.v3_honest_search import OutOfCalls

CASES = json.loads((Path(__file__).parent / "page_cases.json").read_text())
VAGUE = "Which team takes care of this ticket?"


def of(kind):
    found = [case for case in CASES if case["what"] == kind]
    assert found
    return found


def test_the_same_tickets():
    for case in of("shop"):
        data = shop(case["seed"])
        piles = (data.pool, data.validation, data.test, data.hidden)
        assert case["first"] == [[[e.ticket, e.team] for e in pile[:3]] for pile in piles]


def test_the_same_answers_of_the_toy_model():
    for case in of("llm"):
        data = shop(case["seed"])
        prompt = Prompt(case["instruction"], tuple(data.pool[i] for i in case["demos"]))
        assert case["says"] == [toy_llm(prompt.text(e.ticket)) for e in data.test[:25]]


def test_the_same_trials():
    for case in of("search"):
        data = shop(case["seed"])
        history = search(toy_llm, data.pool, data.validation[:5], 12, random.Random(case["seed"]), (VAGUE, INSTRUCTION))
        for trial, (instruction, demos, score) in zip(history, case["list"], strict=True):
            assert trial.prompt.instruction == (VAGUE, INSTRUCTION)[instruction]
            assert [data.pool.index(d) for d in trial.prompt.demos] == demos
            assert trial.score == pytest.approx(score, abs=1e-6)


def test_the_same_winners():
    for case in of("optimize"):
        data = shop(case["seed"])
        ask = (case["version"], toy_llm, data, case["seed"], case["trials"], case["calls"])
        if "error" in case:
            with pytest.raises(OutOfCalls if case["error"] == "no calls" else ValueError):
                optimize(*ask)
            continue
        result = optimize(*ask)
        assert [data.pool.index(d) for d in result.prompt.demos] == case["demos"]
        assert result.says == pytest.approx(case["says"], abs=1e-6)
        assert result.truth == pytest.approx(case["truth"], abs=1e-6)
        assert (result.trials, result.calls) == (case["done"], case["spent"])


def test_the_same_formula():
    for case in of("best_of"):
        assert best_of(case["prompts"], case["examples"], 0.75) == pytest.approx(case["value"], abs=1e-6)
