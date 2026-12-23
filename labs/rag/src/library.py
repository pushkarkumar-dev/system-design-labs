"""
The documents, cut into passages. All versions search in the same library.

A search finds passages and not documents, because the language model should get the few
lines that matter. How a document is cut decides what can be found at all: the embedder
reads the beginning of a text and drops the rest without a word. So no passage is longer
than what it reads.
"""

from __future__ import annotations

import re
from typing import Callable, NamedTuple

import numpy as np
from rank_bm25 import BM25Okapi

from src.models import Models


class Passage(NamedTuple):
    document: int  # the number of the document it comes from
    text: str


class Found(NamedTuple):
    index: int  # the place of the passage in the library
    score: float  # what it means depends on the version


class Library:
    def __init__(self, models: Models):
        self.models = models
        self.documents = 0
        self.passages: list[Passage] = []
        self.vectors: np.ndarray | None = None  # one row for each passage
        self.bm25: BM25Okapi | None = None  # built by v1, when it needs it

    def add(self, documents: list[str]) -> int:
        """Cuts and embeds new documents. Returns the number of new passages."""
        new = [
            Passage(number, text)
            for number, document in enumerate(documents, self.documents)
            for text in cut(document, self.models.size, self.models.window)
        ]
        if new:
            vectors = self.models.vectors([passage.text for passage in new])
            self.vectors = vectors if self.vectors is None else np.vstack([self.vectors, vectors])
            self.passages += new
            self.bm25 = None  # it weighs words by how rare they are, and that has changed
        self.documents += len(documents)
        return len(new)

    def text(self, found: Found) -> str:
        return self.passages[found.index].text


def cut(text: str, size: Callable[[str], int], limit: int) -> list[str]:
    """Whole sentences, as many as fit. Each passage starts with the last sentence of the one
    before: "They cost 3 coins a night" needs the sentence in front of it."""
    passages = []
    passage: list[str] = []
    for sentence in sentences(text, size, limit):
        if size(" ".join([*passage, sentence])) > limit:
            passages.append(" ".join(passage))
            passage = passage[-1:]
            if size(" ".join([*passage, sentence])) > limit:
                passage = []
        passage.append(sentence)
    if passage:
        passages.append(" ".join(passage))
    return passages


def sentences(text: str, size: Callable[[str], int], limit: int) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n+", text)
    return [piece for part in parts if part.strip() for piece in halves(part.strip(), size, limit)]


def halves(text: str, size: Callable[[str], int], limit: int) -> list[str]:
    """A sentence that is too long on its own, such as a table, is halved until it fits."""
    if size(text) <= limit:
        return [text]
    middle = text.rfind(" ", 1, len(text) // 2 + 1)
    if middle < 0:
        middle = len(text) // 2
    return [*halves(text[:middle].strip(), size, limit), *halves(text[middle:].strip(), size, limit)]
