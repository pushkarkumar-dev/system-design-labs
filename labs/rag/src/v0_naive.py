"""
v0: search by meaning.

A model turns every passage into 384 numbers, long before anybody asks. The question gets
its numbers too, and the passages with the most similar ones win. That finds "Dogs are
welcome" for somebody who asks about a puppy.

What is wrong with v0: names and codes have no meaning. For the model, E-21 and E-47 are
nearly the same.
"""

from __future__ import annotations

import numpy as np

from src.library import Found, Library


def find(library: Library, question: str, k: int = 3) -> list[Found]:
    if not library.passages:
        return []
    asked = library.models.vectors([question])[0]
    scores = library.vectors @ asked
    best = np.argsort(-scores, kind="stable")[:k]
    return [Found(int(i), float(scores[i])) for i in best]
