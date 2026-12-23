"""The switch: the same tickets and the same model, a prompt from each version."""

from __future__ import annotations

import random
from dataclasses import dataclass

from .tickets import Data
from .v0_instruction import INSTRUCTION, Prompt, score
from .v1_demos import first_demos
from .v2_search import search, winner
from .v3_honest_search import Limited, honest_search

VERSIONS = ("v0", "v1", "v2", "v3")
FEW = 5  # validation tickets that v0, v1 and v2 look at


@dataclass(frozen=True)
class Result:
    prompt: Prompt
    says: float  # the score that this version reports
    truth: float  # the score on 1,000 tickets that nobody has seen
    trials: int
    calls: int  # to find the prompt, without the 1,000 for the truth


def optimize(version, llm, data: Data, seed=0, trials=10, calls=5000, instructions=(INSTRUCTION,)) -> Result:
    counted = Limited(llm, calls)
    few = data.validation[:FEW]
    dice = random.Random(seed)
    done = 1

    if version == "v0":
        prompt = Prompt(instructions[0])
        says = score(counted, prompt, few)
    elif version == "v1":
        prompt = first_demos(data.pool, instructions[0])
        says = score(counted, prompt, few)
    elif version == "v2":
        best = winner(search(counted, data.pool, few, trials, dice, instructions))
        prompt, says, done = best.prompt, best.score, trials
    elif version == "v3":
        report = honest_search(
            counted, data.pool, data.validation, data.test, trials, dice, calls, instructions
        )
        prompt, says, done = report.prompt, report.score, report.trials
    else:
        raise ValueError(f"no version {version!r}, there is {', '.join(VERSIONS)}")

    return Result(prompt, says, score(llm, prompt, data.hidden), done, counted.used)
