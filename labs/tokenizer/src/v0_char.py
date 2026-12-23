"""v0: one token for each character.

The vocabulary is the list of characters in the training text. That fits in a
head, and it has two problems:

- A text has as many tokens as characters, and a model has to read all of them.
- A character that is not in the training text has no number. It becomes UNK,
  and nobody can get it back.

v1 solves both. It starts from bytes, and it merges.
"""

from __future__ import annotations

UNK = "<UNK>"


class CharTokenizer:
    def __init__(self) -> None:
        self.chars: list[str] = []        # id -> character
        self.vocab: dict[str, int] = {}   # character -> id

    def train(self, text: str) -> None:
        self.chars = [UNK] + sorted(set(text))
        self.vocab = {ch: i for i, ch in enumerate(self.chars)}

    def encode(self, text: str) -> list[int]:
        if not self.vocab:
            raise RuntimeError("train() comes first")
        ids = []
        for ch in text:
            ids.append(self.vocab.get(ch, 0))
        return ids

    def decode(self, ids: list[int]) -> str:
        return "".join(self.chars[i] for i in ids)

    @property
    def vocab_size(self) -> int:
        return len(self.chars)
