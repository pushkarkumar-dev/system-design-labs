"""v1: byte-pair encoding (BPE).

Start with the 256 bytes. Every text is made of bytes, so nothing is unknown
any more. Then find the two neighbours that stand side by side most often, make
them one new token, and start again:

    aaabdaaabac         11 tokens, "aa" is there most often
    [aa]abd[aa]abac      9 tokens

A new text gets the same merges in the same order. The model has only seen the
numbers that this order gives, so no other order will do.

What is still wrong: a merge does not know what a word is. "dog " and "dog."
become tokens of their own, so one word has many numbers. v2 solves that.

The idea for language models: Sennrich et al. 2016, arXiv 1508.07909.
"""

from __future__ import annotations

from collections import Counter

Pair = tuple[int, int]


class BPETokenizer:
    def __init__(self) -> None:
        self.rules: dict[Pair, int] = {}   # pair -> new id, in the order learned
        self.vocab: dict[int, bytes] = {}  # id -> the bytes it stands for
        self.pairs_read = 0                # how much work the training was

    def start(self, vocab_size: int = 1000) -> None:
        if vocab_size <= 256:
            raise ValueError(f"vocab_size must be > 256, got {vocab_size}")
        self.rules = {}
        self.vocab = {i: bytes([i]) for i in range(256)}
        self.pairs_read = 0

    def learn(self, pair: Pair, new_id: int) -> None:
        left, right = pair
        self.rules[pair] = new_id
        self.vocab[new_id] = self.vocab[left] + self.vocab[right]

    def train(self, text: str, vocab_size: int = 1000) -> None:
        self.start(vocab_size)
        ids = list(text.encode("utf-8"))
        for new_id in range(256, vocab_size):
            counts = Counter(pairs(ids))
            self.pairs_read += counts.total()
            pair = most_frequent(counts)
            if pair is None:
                break
            self.learn(pair, new_id)
            ids = merge(ids, pair, new_id)

    def encode(self, text: str) -> list[int]:
        if not self.vocab:
            raise RuntimeError("train() comes first")
        ids = list(text.encode("utf-8"))
        for pair, new_id in self.rules.items():
            ids = merge(ids, pair, new_id)
        return ids

    def decode(self, ids: list[int]) -> str:
        """Join the bytes first, then read them as text: one character can be
        spread over several tokens. A number that is no token is a KeyError."""
        data = b"".join(self.vocab[i] for i in ids)
        return data.decode("utf-8", errors="replace")

    @property
    def vocab_size(self) -> int:
        return len(self.vocab)

    @property
    def merges(self) -> list[tuple[Pair, int]]:
        """The rules as ((left, right), new_id), the first one learned first."""
        return list(self.rules.items())

    def token_to_bytes(self, token_id: int) -> bytes:
        return self.vocab[token_id]

    def token_to_str(self, token_id: int) -> str:
        """For people to read. A piece of a character is shown as �."""
        return self.vocab[token_id].decode("utf-8", errors="replace")


def pairs(ids: list[int]) -> list[Pair]:
    return list(zip(ids, ids[1:]))


def most_frequent(counts: Counter[Pair]) -> Pair | None:
    """The pair that is there most often, or None if no pair is there twice.
    A tie goes to the higher numbers, so the same text always gives the same rules."""
    pair = max(counts, key=lambda p: (counts[p], p), default=None)
    if pair is None or counts[pair] < 2:
        return None
    return pair


def merge(ids: list[int], pair: Pair, new_id: int) -> list[int]:
    """From left to right: "aaa" becomes [aa]a."""
    out = []
    i = 0
    while i < len(ids):
        if i + 1 < len(ids) and (ids[i], ids[i + 1]) == pair:
            out.append(new_id)
            i += 2
        else:
            out.append(ids[i])
            i += 1
    return out
