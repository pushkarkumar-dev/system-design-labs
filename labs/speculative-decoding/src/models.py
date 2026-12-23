"""The language models of this lab: tokens in, chances out.

One call answers for EVERY place in the text, not only for the last one:

    rows = model(tokens)
    rows[i]       # the chances for the token that comes after tokens[: i + 1]

Real language models work like that too, and it is the reason why speculative
decoding can be fast: checking five guesses needs one call, not five.

`parents[i]` is the place of the token before token i. Leave it out for a normal
line of text. Version 3 uses it to put several continuations into one call.
"""

from __future__ import annotations

import math
import random

import torch

# A language that is small enough to check every chance by hand.
WORDS = "the a cat dog sits runs on under mat tree and . <end>".split()
END = WORDS.index("<end>")

# The small model has read one sentence, again and again.
LEARNED = "the cat sits on the mat ."

# What may follow each word, and how often. This is the big model.
SENTENCES = {
    "the": {"cat": 0.30, "dog": 0.25, "mat": 0.25, "tree": 0.20},
    "a": {"dog": 0.30, "tree": 0.30, "cat": 0.25, "mat": 0.15},
    "cat": {"sits": 0.50, "runs": 0.30, "and": 0.15, ".": 0.05},
    "dog": {"runs": 0.50, "sits": 0.30, "and": 0.15, ".": 0.05},
    "sits": {"on": 0.45, "under": 0.25, ".": 0.25, "and": 0.05},
    "runs": {".": 0.35, "under": 0.30, "and": 0.20, "on": 0.15},
    "on": {"the": 0.70, "a": 0.30},
    "under": {"the": 0.60, "a": 0.40},
    "mat": {".": 0.75, "and": 0.25},
    "tree": {".": 0.70, "and": 0.30},
    "and": {"the": 0.45, "a": 0.25, "sits": 0.15, "runs": 0.15},
    ".": {"the": 0.45, "<end>": 0.30, "a": 0.25},
    "<end>": {"the": 0.60, "a": 0.40},
}


def encode(text: str) -> list[int]:
    """Words to numbers. Raises ValueError for a word the models don't know."""
    return [WORDS.index(word) for word in text.split()]


def decode(tokens: list[int]) -> str:
    return " ".join(WORDS[token] for token in tokens)


class TableModel:
    """Looks at the last word only: table[last word][next word] is a chance."""

    def __init__(self, table):
        self.table = torch.as_tensor(table, dtype=torch.float64)

    def __call__(self, tokens, parents=None):
        return self.table[tokens]


def big_model() -> TableModel:
    rows = [[SENTENCES[word].get(after, 0.0) for after in WORDS] for word in WORDS]
    return TableModel(rows)


def small_model(big: TableModel, knows: float) -> TableModel:
    """A cheaper model. knows 1: a perfect copy. knows 0: nothing but its sentence."""
    return TableModel(knows * big.table + (1 - knows) * one_sentence())


def one_sentence() -> torch.Tensor:
    """What a model says that has learned LEARNED by heart.

    After a word of the sentence: what came next there. After any other word: a
    word of the sentence, the common ones more often.
    """
    seen = encode(LEARNED)
    table = torch.zeros(len(WORDS), len(WORDS), dtype=torch.float64)
    common = torch.zeros(len(WORDS), dtype=torch.float64)
    for word, after in zip(seen, seen[1:] + seen[:1]):
        table[word][after] += 1
        common[word] += 1
    table[table.sum(dim=1) == 0] = common
    return table / table.sum(dim=1, keepdim=True)


def at_temperature(model, temperature: float):
    """0 always takes the best token, 1 changes nothing.

    The check has to compare the rows that the tokens are really drawn from. So
    the temperature belongs here, in the model, and not into the drawing.
    """

    def warmed(tokens, parents=None):
        rows = model(tokens, parents)
        if temperature == 0:
            best = rows.argmax(dim=-1)
            return torch.nn.functional.one_hot(best, rows.shape[-1]).double()
        rows = rows ** (1 / temperature)
        return rows / rows.sum(dim=-1, keepdim=True)

    return warmed


def ancestors(parents) -> torch.Tensor:
    """Which tokens may each token look at? Itself and the ones before it.

    In a line that is the usual triangle. In a tree a guess must not see the
    other guesses for the same place.
    """
    size = len(parents)
    sees = torch.zeros(size, size, dtype=torch.bool)
    for i, parent in enumerate(parents):
        if parent >= 0:
            sees[i] = sees[parent]
        sees[i, i] = True
    return sees


class TinyTransformer:
    """Two layers of real attention with random weights. It has learned nothing.

    The table looks at one word only, so it cannot notice a wrong mask or a
    wrong position. This model can: every row depends on all words before it.
    """

    def __init__(self, vocabulary: int, seed: int, size: int = 16, longest: int = 64):
        rng = torch.Generator().manual_seed(seed)

        def weights(*shape):
            return torch.randn(*shape, generator=rng, dtype=torch.float64)

        self.words = weights(vocabulary, size)
        self.places = weights(longest, size)
        self.layers = [weights(3, size, size) / size**0.5 for _ in range(2)]

    def __call__(self, tokens, parents=None):
        if parents is None:
            parents = range(-1, len(tokens) - 1)
        sees = ancestors(parents)
        depth = sees.sum(dim=1) - 1  # the third word of its line has place 2

        x = self.words[tokens] + self.places[depth]
        for query, key, value in self.layers:
            match = (x @ query) @ (x @ key).T / math.sqrt(x.shape[1])
            match = match.masked_fill(~sees, -math.inf)
            x = x + match.softmax(dim=1) @ (x @ value)
        return (x @ self.words.T / math.sqrt(x.shape[1])).softmax(dim=1)


class Dice:
    """All the luck of one run. The same seed gives the same text again."""

    def __init__(self, seed: int = 0):
        self.random = random.Random(seed)

    def chance(self, p) -> bool:
        return self.random.random() < float(p)

    def pick(self, chances) -> int:
        tokens = range(len(chances))
        return self.random.choices(tokens, chances.tolist())[0]


class Counted:
    """Counts how often a model is called, and how long the text was."""

    def __init__(self, model):
        self.model = model
        self.calls = 0
        self.length = 0

    def __call__(self, tokens, parents=None):
        self.calls += 1
        self.length = len(tokens)
        return self.model(tokens, parents)
