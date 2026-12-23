"""
v0: one text, one run of the model.

The model is one machine that does one thing at a time. Every run costs something to start,
whatever it carries. With one text in each run, that cost is paid for every single text.

What is wrong with v0: when many texts come at once, they stand in line, and the model
spends much of its time starting.
"""

from __future__ import annotations

from threading import Lock

import numpy as np


class OneByOne:
    def __init__(self, model):
        self.model = model
        self.busy = Lock()

    def embed_one(self, text: str) -> np.ndarray:
        with self.busy:
            return self.model.encode([text])[0]

    def embed(self, texts: list[str]) -> np.ndarray:
        return np.stack([self.embed_one(text) for text in texts])
