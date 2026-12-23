"""
v3: a passage has to be good enough. When none is, nobody asks the language model.

The scores of v0 and v1 only make an order: something is always first. The score of the
second model says how well a question and a passage fit, so we can draw a line. With no
passage above it, the honest answer is that the documents do not say.

The line is not a law of nature, and the scores of this model are not percentages: on this
handbook many right passages get less than 0. Take questions whose answer you know, and
questions without one, and look what each line costs: python -m src.eval shows both.

What is wrong with v3: it still searches only once. A question that needs two passages, one
to know what to look for in the other, gets half an answer.
"""

from __future__ import annotations

from src import v2_rerank as v2
from src.library import Found, Library

LINE = -8.0


def find(library: Library, question: str, k: int = 3) -> list[Found]:
    found = v2.find(library, question, k)
    return [
        one
        for one in found
        if one.score > LINE
    ]
