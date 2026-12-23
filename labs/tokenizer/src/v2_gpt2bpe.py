"""v2: cut the text into words first, as GPT-2 does.

A merge may only happen inside a word. The space belongs to the word after it:

    "The dog. The dog!"  ->  "The", " dog", ".", " The", " dog", "!"

So " dog" is always the same tokens, whatever stands next to it, and no place
in the vocabulary is wasted on "dog." and "dog!". The GPT-2 paper gives this
reason (Radford et al. 2019, section 2.2).

What is still wrong: training counts all the pairs of the whole text again for
every single merge, and encode() tries every rule on every word. v3 solves that.
"""

from __future__ import annotations

from collections import Counter

import regex  # like `re`, but it knows \p{L} (letters) and \p{N} (digits)

from . import tokenizer_json
from .v1_bpe import BPETokenizer, merge, most_frequent, pairs

# The pattern of OpenAI's encoder.py. A word is an English ending like 't, or
# letters, or digits, or other signs (each with at most one space in front), or
# spaces. Every character fits one of them, so no character gets lost.
WORDS = regex.compile(
    r"'s|'t|'re|'ve|'m|'ll|'d"
    r"| ?\p{L}+"
    r"| ?\p{N}+"
    r"| ?[^\s\p{L}\p{N}]+"
    r"|\s+(?!\S)|\s+"
)


def split(text: str) -> list[str]:
    return WORDS.findall(text)


class GPT2BPETokenizer(BPETokenizer):
    def train(self, text: str, vocab_size: int = 1000) -> None:
        self.start(vocab_size)
        words = [list(w.encode("utf-8")) for w in split(text)]
        for new_id in range(256, vocab_size):
            counts: Counter = Counter()
            for word in words:
                counts.update(pairs(word))
            self.pairs_read += counts.total()
            pair = most_frequent(counts)
            if pair is None:
                break
            self.learn(pair, new_id)
            words = [merge(w, pair, new_id) for w in words]

    def encode(self, text: str) -> list[int]:
        if not self.vocab:
            raise RuntimeError("train() comes first")
        ids = []
        for word in split(text):
            ids += self.encode_word(word)
        return ids

    def encode_word(self, word: str) -> list[int]:
        ids = list(word.encode("utf-8"))
        for pair, new_id in self.rules.items():
            ids = merge(ids, pair, new_id)
        return ids

    def save(self, path: str) -> None:
        """Write a tokenizer.json, the file format of the Hugging Face library.
        Python, Rust and Java read it, and all of them give the same numbers."""
        tokenizer_json.write(path, self.vocab, list(self.rules))

    def load(self, path: str) -> None:
        rules = tokenizer_json.read(path)
        self.start()
        for new_id, pair in enumerate(rules, start=256):
            self.learn(pair, new_id)
