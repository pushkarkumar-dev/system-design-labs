"""
v2: every index knows which model made its numbers, and a new model gets an index of its own.

A search with the numbers of one model over the numbers of another raises no error. It
answers, and the answers are wrong. So the new index is filled beside the old one, which
goes on answering. New documents go into both. Only when every document is in the new
index does the switch turn over, in one step.

A caller who keeps vectors of their own keeps the name of the model with them, and asks for
that model by its name. A name like "the current one" would move under their feet.

What is wrong with v2: while the switch is being prepared, every document is stored twice
and computed a second time. That is the price of never mixing.
"""

from __future__ import annotations

import numpy as np

from src.v1_batched import Batcher


class WrongModel(ValueError):
    pass


class NotReady(RuntimeError):
    pass


class Index:
    def __init__(self, model: str):
        self.model = model  # the name of the model that made these numbers
        self.vectors: dict[str, np.ndarray] = {}

    def put(self, doc: str, vector: np.ndarray) -> None:
        self.vectors[doc] = vector

    def search(self, model: str, vector: np.ndarray, k: int = 5) -> list[tuple[str, float]]:
        if model != self.model:
            raise WrongModel(f"map of {self.model}, asked by {model}")
        scores = []
        for doc, kept in list(self.vectors.items()):
            scores.append((doc, float(kept @ vector)))
        return sorted(scores, key=lambda one: -one[1])[:k]


class Versioned:
    def __init__(self, batcher: Batcher):
        self.batchers = {batcher.model.name: batcher}
        self.texts: dict[str, str] = {}
        self.live = Index(batcher.model.name)
        self.next: Index | None = None  # filled while the live one answers

    def embed(self, texts: list[str], model: str | None = None) -> tuple[str, np.ndarray]:
        name = model or self.live.model
        return name, self.batchers[name].embed(texts)  # the caller learns the real name

    def add(self, doc: str, text: str) -> None:
        self.texts[doc] = text
        for index in (self.live, self.next):
            if index:
                _, (vector,) = self.embed([text], index.model)
                index.put(doc, vector)

    def search(self, question: str, k: int = 5) -> list[tuple[str, float]]:
        index = self.live  # read once, so that a switch cannot come in between
        model, (vector,) = self.embed([question], index.model)
        return index.search(model, vector, k)

    def start_upgrade(self, batcher: Batcher) -> None:
        if batcher.model.name == self.live.model:
            raise NotReady(f"{self.live.model} is the live model already")
        self.batchers[batcher.model.name] = batcher
        self.next = Index(batcher.model.name)

    def missing(self) -> list[str]:
        if self.next is None:
            return []
        return [doc for doc in list(self.texts) if doc not in self.next.vectors]

    def fill(self, at_most: int = 32) -> int:
        """Computes a few of the missing documents. Returns how many are still missing."""
        docs = self.missing()[:at_most]
        if docs:
            texts = [self.texts[doc] for doc in docs]
            _, vectors = self.embed(texts, self.next.model)
            for doc, vector in zip(docs, vectors):
                self.next.put(doc, vector)
        return len(self.missing())

    def switch(self) -> None:
        if self.next is None:
            raise NotReady("no new index is being filled")
        left = len(self.missing())
        if left > 0:
            raise NotReady(f"{left} documents are still missing")
        self.live, self.next = self.next, None


def distance(a: np.ndarray, b: np.ndarray) -> float:
    """The average cosine distance between the two vectors of the same text. It is near 0 for
    two copies of one model. For two models it says only that their numbers differ."""
    return float(np.mean(1 - np.sum(a * b, axis=1)))


def shared_neighbours(a: np.ndarray, b: np.ndarray, k: int = 10) -> float:
    """Which part of each text's k nearest texts both models agree on. It compares who is
    close to whom, inside one model each, so it works across models."""

    def nearest(vectors: np.ndarray) -> np.ndarray:
        similar = vectors @ vectors.T
        np.fill_diagonal(similar, -np.inf)  # a text is not its own neighbour
        return np.argsort(-similar, axis=1, kind="stable")[:, :k]

    pairs = zip(nearest(a), nearest(b))
    return float(np.mean([len(set(one) & set(other)) / k for one, other in pairs]))
