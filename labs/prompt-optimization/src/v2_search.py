"""v2: try many sets of examples and keep the best.

Every trial draws five examples from the pool, builds a prompt and tests it on a
few other tickets, the validation tickets. The prompt with the best score wins.

    trial 1    demos 3 17 8 12 5     right right wrong right wrong    60%
    trial 2    demos 9 1 14 6 19     right right right right right   100%   <- wins

It works, and it is what BootstrapFewShotWithRandomSearch in DSPy does. (DSPy can
do one step more: when an answer has steps in between that nobody has written
down, it lets the model write them.)

The problem: five validation tickets are few, and the winner was picked BECAUSE
its score was high. Some of that is luck. Ten prompts that are all right 75% of
the time have a winner with 98.7% on average (see `best_of`). So the score of the
winner is not what it will do tomorrow.
"""

from __future__ import annotations

from dataclasses import dataclass
from math import comb

from .v0_instruction import INSTRUCTION, Prompt, score
from .v1_demos import DEMOS


@dataclass(frozen=True)
class Trial:
    prompt: Prompt
    score: float


def search(
    llm, pool, validation, trials, dice,
    instructions=(INSTRUCTION,),
):
    """All trials. The best one is `winner(trials)`."""
    history = []
    for _ in range(trials):
        prompt = Prompt(
            instruction=dice.choice(instructions),
            demos=tuple(dice.sample(pool, DEMOS)),
        )
        result = score(llm, prompt, validation)
        history.append(Trial(prompt, result))
    return history


def winner(history: list[Trial]) -> Trial:
    return max(history, key=lambda trial: trial.score)


def best_of(prompts: int, examples: int, truth: float) -> float:
    """The average score of the winner when all prompts are equally good.

    Exact, no simulation. Everything above `truth` is luck.
    """
    average = 0.0
    below = 0.0  # the chance that all prompts have fewer than k right
    one = 0.0  # the chance that one prompt has k right or fewer
    for k in range(examples + 1):
        one += comb(examples, k) * truth**k * (1 - truth) ** (examples - k)
        average += k / examples * (one**prompts - below)
        below = one**prompts
    return average
