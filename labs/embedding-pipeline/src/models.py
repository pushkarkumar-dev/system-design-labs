"""The embedding model. The rest of the lab needs nothing from it but a name and encode()."""

from __future__ import annotations

import numpy as np

SMALL, BIGGER = "all-MiniLM-L6-v2", "all-MiniLM-L12-v2"  # both make 384 numbers for a text


class Model:
    def __init__(self, name: str = SMALL, device: str | None = None):
        from sentence_transformers import SentenceTransformer  # here: the tests run without it

        self.name = name
        self.net = SentenceTransformer(f"sentence-transformers/{name}", device=device)

    def encode(self, texts: list[str]) -> np.ndarray:
        """One row for each text, of length 1. So the product of two rows is their cosine."""
        return self.net.encode(texts, normalize_embeddings=True, show_progress_bar=False)

    def tokens(self, texts: list[str]) -> int:
        return sum(len(self.net.tokenizer.tokenize(text)) for text in texts)
