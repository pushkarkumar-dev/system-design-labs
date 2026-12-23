"""The lab page runs these decoders again in JavaScript. Does it do the same?

page_cases.json holds texts of the page and every roll of its dice. Here the
real code plays the same rolls, and it has to write the same words.
"""

import json
import random
from pathlib import Path

import pytest

from src.decoder import write
from src.models import END, Dice, big_model, decode, encode, small_model
from src.speedup import Costs

CASES = json.loads((Path(__file__).parent / "page_cases.json").read_text())
BIG = big_model()


class Rolls(random.Random):
    """Dice that fall as they fell on the page."""

    def __new__(cls, rolls):
        return super().__new__(cls)

    def __init__(self, rolls):
        super().__init__()
        self.rolls = iter(rolls)

    def random(self):
        return next(self.rolls)


def name(case):
    end = "-end" if case["end"] else ""
    return f"{case['version']}-{case['knows']}-{case['draft']}-{case['batch']}{end}"


@pytest.mark.parametrize("case", CASES, ids=name)
def test_the_page_writes_what_the_code_writes(case):
    dice = Dice()
    dice.random = Rolls(case["rolls"])
    run = write(
        case["version"],
        encode(case["prompt"]),
        small_model(BIG, case["knows"]),
        BIG,
        dice,
        K=case["K"],
        costs=Costs(draft=case["draft"], batch=case["batch"]),
        length=case["length"],
        end=END if case["end"] else None,
    )

    assert decode(run.tokens) == case["text"]
    assert run.target_calls == case["calls"]
    assert run.draft_calls == case["draftCalls"]
    assert (run.guessed, run.kept) == (case["guessed"], case["kept"])
    assert run.time == pytest.approx(case["time"], abs=1e-5)
    assert next(dice.random.rolls, None) is None  # not one roll more or less
