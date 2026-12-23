"""The two models of this lab. Both are small and need no graphics card."""

from __future__ import annotations

from functools import cached_property

import numpy as np
from sentence_transformers import CrossEncoder, SentenceTransformer


class Models:
    def __init__(self, device: str | None = None):
        self.device = device  # None: the library takes the fastest one it finds

    @cached_property
    def embedder(self) -> SentenceTransformer:
        """Turns a text into 384 numbers. Texts that mean the same get similar numbers."""
        return SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2", device=self.device)

    @cached_property
    def reader(self) -> CrossEncoder:
        """Reads a question and a passage together, and says how well they fit."""
        return CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2", device=self.device)

    @property
    def window(self) -> int:
        """How many tokens of a text the embedder reads. It drops the rest and does not say so."""
        return self.embedder.max_seq_length - 2  # two are taken by the marks for start and end

    def size(self, text: str) -> int:
        """The length of a text in tokens, counted the way the embedder counts."""
        return len(self.embedder.tokenizer.tokenize(text, verbose=False))  # a long text is cut later

    def vectors(self, texts: list[str]) -> np.ndarray:
        """One row for each text, of length 1. So the product of two rows is their cosine."""
        return self.embedder.encode(texts, normalize_embeddings=True)

    def read(self, question: str, texts: list[str]) -> np.ndarray:
        """One score for each text. Higher is better. The numbers are not percentages."""
        return self.reader.predict([(question, text) for text in texts])
