"""The texts this lab learns from, and the numbers that stand for their words.

`cafe` is made up here: friends at a table, and who ordered what. A model learns
it in a minute or two, and we always know which next word is right.
`shakespeare` is about a million letters from his plays, for a longer run.
"""

import math
import random
import re
import urllib.request
from pathlib import Path

import torch

LAB = Path(__file__).resolve().parent.parent
SHAKESPEARE = (
    "https://raw.githubusercontent.com/karpathy/char-rnn/"
    "master/data/tinyshakespeare/input.txt"
)


# ── Words and numbers ────────────────────────────────────────────────────────

class Tokenizer:
    """Every token has a number: its place in `vocab`. A token is a word or a letter."""

    def __init__(self, vocab, words):
        self.vocab = list(vocab)
        self.words = words
        self.number = {token: i for i, token in enumerate(self.vocab)}

    def encode(self, text):
        tokens = re.findall(r"\w+|[^\w\s]", text.lower()) if self.words else list(text)
        unknown = sorted({t for t in tokens if t not in self.number})
        if unknown:
            raise ValueError("this model does not know: " + " ".join(unknown))
        return [self.number[t] for t in tokens]

    def decode(self, ids):
        tokens = [self.vocab[i] for i in ids]
        if not self.words:
            return "".join(tokens)
        return re.sub(r" ([?.])", r"\1", " ".join(tokens))


# ── A table in a café ────────────────────────────────────────────────────────

NAMES = "ana ben cem dia eli fay gus hal".split()
THINGS = "tea milk soup cake rice fish pie jam".split()
WORDS = NAMES + THINGS + "for who gets first was ? .".split()

# How often a sentence comes. Four kinds, and each one asks for something else:
SENTENCES = {
    "new order": 2,      # "milk for ben ."            nobody can know who comes next
    "again": 2,          # "milk for ben ."            look it up
    "who gets": 2,       # "who gets milk ? ben ."     look it up
    "first was": 1,      # "first was ana ."           look at the right place
}

# No text ever says this. Write it yourself, and see if the model believes you:
# then it reads your text, and does not only repeat what it was trained on.
NEVER = ("fish", "ana")


def may_order(thing, gets):
    """Who can still order this: friends who have nothing yet."""
    return [n for n in NAMES if n not in gets.values() and (thing, n) != NEVER]


def evening(rng, length):
    """Friends sit at a table. Each orders one thing, and nothing is ordered twice.
    First come two orders: with only one, no question would be a question.

    Returns (word, chance) pairs. The chance is that of a perfect reader, who
    knows these rules and forgets nothing: 1 where the text gave the answer away.
    """
    gets = {}  # thing: friend, in the order in which they came
    told = []
    while len(told) < length:
        free = [t for t in THINGS if t not in gets and may_order(t, gets)]
        odds = dict(SENTENCES) if len(gets) >= 2 else {"new order": 1}
        if not free:
            odds["new order"] = 0
        chance = {kind: n / sum(odds.values()) for kind, n in odds.items()}
        kind = rng.choices(list(chance), chance.values())[0]
        if kind == "new order":
            thing = rng.choice(free)
            friends = may_order(thing, gets)
            gets[thing] = rng.choice(friends)
            told += [(thing, chance[kind] / len(free)), ("for", 1), (gets[thing], 1 / len(friends)), (".", 1)]
            continue
        thing = rng.choice(list(gets))
        if kind == "again":
            told += [(thing, chance[kind] / len(gets)), ("for", 1), (gets[thing], 1), (".", 1)]
            continue
        if kind == "who gets":
            told += [("who", chance[kind]), ("gets", 1), (thing, 1 / len(gets)), ("?", 1), (gets[thing], 1), (".", 1)]
        if kind == "first was":
            first = next(iter(gets.values()))
            told += [("first", chance[kind]), ("was", 1), (first, 1), (".", 1)]
    return told[:length]


def cafe(seed, count, length):
    """`count` evenings as numbers, one in each row, and the best loss that is possible.

    Nobody can know what is ordered next. So even a perfect reader has a loss.
    A model that gets below it has seen the answers.
    """
    rng = random.Random(seed)
    told = [evening(rng, length) for _ in range(count)]
    number = {word: i for i, word in enumerate(WORDS)}
    rows = torch.tensor([[number[word] for word, _ in e] for e in told])
    surprise = [-math.log(chance) for e in told for _, chance in e[1:]]
    return rows, sum(surprise) / len(surprise)


def contradictions(words):
    """The places where a text says something else than it said before."""
    gets, wrong = {}, []
    for i, word in enumerate(words):
        said = words[i:i + 5]
        if said[:2] == ["first", "was"] and len(said) >= 3 and gets:
            if said[2] != next(iter(gets.values())):
                wrong.append(i + 2)
            continue
        if word in THINGS and said[1:2] == ["for"] and len(said) >= 3:
            thing, name, place = word, said[2], i + 2
        elif said[:2] == ["who", "gets"] and said[3:4] == ["?"] and len(said) == 5:
            thing, name, place = said[2], said[4], i + 4
        else:
            continue
        ordered = {n: t for t, n in gets.items()}
        if gets.get(thing, name) != name or ordered.get(name, thing) != thing:
            wrong.append(place)
        else:
            gets[thing] = name
    return wrong


# ── Shakespeare ──────────────────────────────────────────────────────────────

def every_window(ids, length):
    """All pieces of this length in a long text, one in each row. Takes no extra memory."""
    return torch.tensor(ids).unfold(0, length, 1)


def shakespeare(length):
    """His plays, letter by letter. The last tenth is held back, to test on."""
    path = LAB / "data" / "shakespeare.txt"
    if not path.exists():
        path.parent.mkdir(exist_ok=True)
        urllib.request.urlretrieve(SHAKESPEARE, path)
    text = path.read_text(encoding="utf-8")
    tokenizer = Tokenizer(sorted(set(text)), words=False)
    ids = tokenizer.encode(text)
    cut = len(ids) * 9 // 10
    return tokenizer, every_window(ids[:cut], length), every_window(ids[cut:], length)
