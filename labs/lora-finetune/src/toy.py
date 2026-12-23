"""A language model with one weight matrix, and two customers for it.

The model sees its place in the text and the last two words, and guesses the
next word. Every word has a fixed code of 64 signs, +1 or -1. The matrix W
turns the codes of what the model sees into the code of the word that should
follow. W is all there is to learn: 64 x 64 = 4,096 numbers.
"""

from __future__ import annotations

import copy
import functools
import math
from types import SimpleNamespace

import torch
import torch.nn as nn

from .dataset import Example, to_rows
from .training import train

SIZE = 64           # W is SIZE x SIZE
ROOM = 128          # how many words the toy can know
LAST_WORDS = 2      # how many words the model looks back
LONGEST = 32        # words in a text
TARGETS = ("W",)    # the layers that get strips

QUESTIONS = (
    "where is my order?",
    "can i send it back?",
    "are you open today?",
)
PLAIN = (
    "it is on the way.",
    "yes, within thirty days.",
    "yes, until six o'clock.",
)
# The harbour toy shop wants its bot to talk like a pirate.
HARBOUR = (
    "arr, she sails at dawn, matey.",
    "aye, bring her back to port, matey.",
    "aye, till the sun sinks, matey.",
)
# The manor hotel wants a butler.
MANOR = (
    "good day, your parcel travels with great care.",
    "certainly, we shall collect it with great pleasure.",
    "indeed, our doors stay open until six o'clock.",
)


class ToyTokenizer:
    """One number for every word. It has the methods of a Hugging Face tokenizer that the lab needs."""

    pad_token_id = 0
    eos_token_id = 1

    def __init__(self):
        self.words = ["<filling>", "<end>"]
        self.learn(" ".join(QUESTIONS + PLAIN + HARBOUR + MANOR))

    def learn(self, text: str) -> None:
        """New words get the next free numbers."""
        new = [word for word in dict.fromkeys(text.split()) if word not in self.words]
        if len(self.words) + len(new) > ROOM:
            raise ValueError(f"the toy has no room for more than {ROOM} words")
        self.words += new

    def encode(self, text: str, add_special_tokens: bool = True) -> list[int]:
        unknown = [word for word in text.split() if word not in self.words]
        if unknown:
            raise ValueError(f"the toy does not know the word {unknown[0]!r}")
        return [self.words.index(word) for word in text.split()]

    def decode(self, ids: list[int], skip_special_tokens: bool = True) -> str:
        # A number that no word has yet is a question mark. Only a badly trained model says one.
        return " ".join(self.words[i] if i < len(self.words) else "?" for i in ids)


class ToyModel(nn.Module):
    """Takes the same arguments as a Hugging Face model, and gives back `.logits`."""

    def __init__(self, seed: int = 1):
        super().__init__()
        dice = torch.Generator().manual_seed(seed)
        reads = signs(LAST_WORDS, ROOM, SIZE, dice=dice) / math.sqrt(SIZE)
        reads[:, ToyTokenizer.pad_token_id] = 0
        place = signs(LONGEST, SIZE, dice=dice) * 2 / math.sqrt(SIZE)
        says = signs(ROOM, SIZE, dice=dice)
        # Fixed codes, not weights: nobody ever trains them.
        self.register_buffer("reads", reads)
        self.register_buffer("place", place)
        self.register_buffer("says", says)

        self.W = nn.Linear(SIZE, SIZE, bias=False)
        nn.init.zeros_(self.W.weight)
        self.config = SimpleNamespace(max_position_embeddings=LONGEST)

    def forward(self, input_ids, attention_mask=None, position_ids=None):
        length = input_ids.shape[1]
        if position_ids is None:
            position_ids = torch.arange(length).expand_as(input_ids)

        x = self.place[position_ids]
        for back in range(LAST_WORDS):
            x[:, back:] += self.reads[back][input_ids[:, :length - back]]
        return SimpleNamespace(logits=self.W(x) @ self.says.T)


def signs(*shape: int, dice: torch.Generator) -> torch.Tensor:
    """+1 and -1, thrown once and never changed."""
    return torch.randint(0, 2, shape, generator=dice) * 2.0 - 1


def examples(answers: tuple[str, ...]) -> list[Example]:
    return [Example(question, answer) for question, answer in zip(QUESTIONS, answers)]


def rows(answers: tuple[str, ...], tokenizer: ToyTokenizer | None = None) -> list:
    return to_rows(examples(answers), tokenizer or ToyTokenizer(), LONGEST)


@functools.cache
def _trained(seed: int) -> ToyModel:
    model = ToyModel(seed)
    train(model, rows(PLAIN), steps=100, lr=0.02)
    return model


def base_model(seed: int = 1) -> ToyModel:
    """The model that everybody starts from. It gives the plain answers."""
    return copy.deepcopy(_trained(seed))
