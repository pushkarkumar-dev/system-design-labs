"""
v1: search by meaning and by words, and let both lists vote.

BM25 is the formula behind most search boxes: a passage scores for every word of the
question that stands in it, and a rare word counts more. So it finds E-47.

The two scores cannot be compared: one is a cosine, the other has no upper end. So only
the places count. First place in a list gives 1/61 of a vote, second place 1/62, and so
on, and the two lists are added up. This is called reciprocal rank fusion.

What is wrong with v1: the votes know only places. The best passage of a list that found
nothing good counts as much as the best one of a list that is right. Nobody has read the
question and the passage together.
"""

from __future__ import annotations

import re
from collections import Counter

import numpy as np
from rank_bm25 import BM25Okapi

from src import v0_naive as v0
from src.library import Found, Library

CANDIDATES = 20  # how many each list may name


def find(library: Library, question: str, k: int = 3) -> list[Found]:
    by_meaning = v0.find(library, question, CANDIDATES)
    by_words = find_words(library, question, CANDIDATES)
    return vote([by_meaning, by_words])[:k]


def find_words(library: Library, question: str, k: int) -> list[Found]:
    if not library.passages:
        return []
    if library.bm25 is None:
        library.bm25 = BM25Okapi([words(p.text) for p in library.passages])
    scores = library.bm25.get_scores(words(question))
    best = np.argsort(-scores, kind="stable")[:k]
    return [
        Found(int(i), float(scores[i]))
        for i in best
        if scores[i] > 0  # no word in common, no vote
    ]


def words(text: str) -> list[str]:
    """Letters and digits only, so that "E-47?" and "(E-47)" are the same."""
    return re.findall(r"\w+", text.lower())


def vote(lists: list[list[Found]]) -> list[Found]:
    votes: Counter[int] = Counter()
    for found in lists:
        for place, one in enumerate(found, start=1):
            votes[one.index] += 1 / (60 + place)
    return [Found(*most) for most in votes.most_common()]
