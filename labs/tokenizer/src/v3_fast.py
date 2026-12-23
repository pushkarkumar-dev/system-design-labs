"""v3: the same tokens as v2, with much less work.

Training. " the" is in a text hundreds of times, and its pairs are the same every
time. So take each different word once, and remember how often it is there. And a
merge only changes the words that have this pair: take the pairs of those words
out of the counts, merge, and put the new pairs in. All other counts stay right.

Encoding. Don't try every rule. Look at the pairs that the word really has, and
merge the one that was learned first. A word that was done before comes from a
cache.
"""

from __future__ import annotations

from collections import Counter, defaultdict

from .v1_bpe import Pair, merge, most_frequent, pairs
from .v2_gpt2bpe import GPT2BPETokenizer, split

CACHE_SIZE = 50_000  # words. Without a limit, a server would grow forever.


class FastBPETokenizer(GPT2BPETokenizer):
    def __init__(self) -> None:
        super().__init__()
        self.cache: dict[str, list[int]] = {}

    def start(self, vocab_size: int = 1000) -> None:
        super().start(vocab_size)
        # The words in it have the numbers of the old rules.
        self.cache = {}

    def train(self, text: str, vocab_size: int = 1000) -> None:
        self.start(vocab_size)
        often = Counter(split(text))
        parts = {word: list(word.encode("utf-8")) for word in often}
        counts: Counter = Counter()
        where: dict[Pair, set[str]] = defaultdict(set)  # pair -> words that have it

        def put_in(word: str) -> None:
            for pair in pairs(parts[word]):
                self.pairs_read += 1
                counts[pair] += often[word]
                where[pair].add(word)

        def take_out(word: str) -> None:
            for pair in pairs(parts[word]):
                self.pairs_read += 1
                counts[pair] -= often[word]
                where[pair].discard(word)

        for word in parts:
            put_in(word)
        for new_id in range(256, vocab_size):
            pair = most_frequent(counts)
            if pair is None:
                break
            self.learn(pair, new_id)
            for word in list(where[pair]):
                take_out(word)
                parts[word] = merge(parts[word], pair, new_id)
                put_in(word)

    def encode_word(self, word: str) -> list[int]:
        if word in self.cache:
            return self.cache[word]
        ids = list(word.encode("utf-8"))
        while True:
            known = [p for p in pairs(ids) if p in self.rules]
            if not known:
                break
            first = min(known, key=self.rules.get)
            ids = merge(ids, first, self.rules[first])
        if len(self.cache) < CACHE_SIZE:
            self.cache[word] = ids
        return ids
