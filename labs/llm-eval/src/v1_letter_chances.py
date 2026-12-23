"""v1: ask how likely each letter is.

A language model has a chance for every token that could come next. So we don't
let it write at all. We look up the chances of " A", " B", " C" and " D", and the
likeliest letter is its answer. How it would have worded the answer does not
matter any more.

Some models prefer a letter whatever the question is, often the first one, or
the last one in the examples. So we ask once with "N/A" as the question. What
the model says then is its habit, and we divide by it.

The problem: the result is one number, and it looks more certain than it is.
With other questions of the same kind it would have been another number.

The habit test is from "Calibrate Before Use", Zhao et al. (arXiv 2102.09690).
Published scores for MMLU and the like usually leave it out.
"""

from .questions import LETTERS, Question
from .v0_read_letter import prompt

NOTHING = Question("N/A", ("N/A",) * 4, "")


def answers(model, questions, examples):
    """One letter for each question."""
    habit = model.chances(prompt(examples, NOTHING))
    letters = []
    for question in questions:
        chances = model.chances(prompt(examples, question))
        fair = {x: chances[x] / habit[x] for x in LETTERS}
        letters.append(max(fair, key=fair.get))
    return letters
