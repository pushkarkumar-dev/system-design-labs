"""
v2: a second model reads the question together with each of the 20 best passages.

The first model never saw the question and the passage side by side: it made its numbers
for each one alone. The second model reads both as one text and gives one score. That is
much better and much slower, so it only sees what v1 has found. It cannot save what is not
among the 20.

What is wrong with v2: it always hands over three passages, even when the documents say
nothing about the question. The language model then answers from the wrong text.
"""

from __future__ import annotations

from src import v1_hybrid as v1
from src.library import Found, Library


def find(library: Library, question: str, k: int = 3) -> list[Found]:
    found = v1.find(library, question, v1.CANDIDATES)
    if not found:
        return []
    texts = [library.text(one) for one in found]
    scores = library.models.read(question, texts)
    read = [
        Found(one.index, float(score))
        for one, score in zip(found, scores)
    ]
    return sorted(read, key=lambda one: -one.score)[:k]
