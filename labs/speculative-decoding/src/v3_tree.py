"""v3: several guesses for the same place.

A weak draft is often wrong with one guess, but the right word is among its
first three. So v3 lets it make different guesses for the same place. Together
they are a tree, and the tree still goes through the target in ONE call:

    the
        cat
            sits
            runs
        dog
            runs
            and

Each guess may look only at the words on its own path (`ancestors` in
models.py), so the target answers for every path as if it stood alone.

The text still has the same chances as in v0. The guesses for one place are
checked one after the other. When the first is wrong, the second is not checked
against the target, but against what is still missing after the first.

A tuner picks the shape. With a weak draft the tree is wide and short, with a
good one narrow and long. One branch is the line of v2, no branch is v0.

The problem that stays: a tree has many tokens. They are free only while the big
model has time to spare. On a full server it has none, and every version of
guessing costs more than it brings.

Recursive rejection sampling without replacement: Jeon et al. (arXiv 2402.14160).
Trees that fit the machine: Sequoia, Chen et al. (arXiv 2402.12374).
"""

from dataclasses import dataclass, field

import torch

from .speedup import Costs, expected_speedup
from .v1_guess_and_check import missing

FADE = 0.98  # about the last 50 tests of each branch matter
TRY_AGAIN = 16

# (width, depth): guesses for each place, and how many places ahead.
SHAPES = [(1, 0)] + [(width, depth) for width in (1, 2, 3) for depth in range(1, 9)]


def tree_step(context, draft, target, width, depth, dice):
    """Returns the new tokens, and which guesses were tested."""
    tree = grow(context, draft, width, depth, dice)
    p = target(tree.tokens, tree.parents)
    last = len(context) - 1
    tokens = follow(last, tree, p, dice)
    return tokens, tree.tests


@dataclass
class Tree:
    tokens: list  # the text, and behind it every guess
    parents: list  # for each token the place of the one before it
    q: dict = field(default_factory=dict)  # what the draft wants after a place
    after: dict = field(default_factory=dict)  # the guesses after a place
    tests: list = field(default_factory=list)  # (first, second or third guess, kept?)


def grow(context, draft, width, depth, dice):
    """One call of the draft for each level of the tree."""
    tree = Tree(list(context), list(range(-1, len(context) - 1)))
    level = [len(context) - 1]
    for _ in range(depth):
        rows = draft(tree.tokens, tree.parents)
        next_level = []
        for place in level:
            tree.q[place] = rows[place]
            tree.after[place] = add_guesses(tree, place, width, dice)
            next_level += tree.after[place]
        level = next_level
    return tree


def add_guesses(tree, place, width, dice):
    """Different guesses for one place: no token is drawn twice."""
    q = tree.q[place]
    places = []
    while len(places) < width and q.sum() > 0:
        token = dice.pick(q)
        q = without(q, token)
        places.append(len(tree.tokens))
        tree.tokens.append(token)
        tree.parents.append(place)
    return places


def follow(place, tree, p, dice):
    """Walks down the tree as long as one of the guesses is kept."""
    want = p[place]
    have = tree.q.get(place)
    for n, guess in enumerate(tree.after.get(place, [])):
        token = tree.tokens[guess]
        good = dice.chance(want[token] / have[token])
        tree.tests.append((n, good))
        if good:
            return [token] + follow(guess, tree, p, dice)
        want = missing(want, have)
        have = without(have, token)
    return [dice.pick(want)]


def without(q, token):
    """What the draft wants when this token is taken already."""
    rest = torch.clone(q)
    rest[token] = 0
    return rest / rest.sum() if rest.sum() > 0 else rest


class ShapeTuner:
    """Like the tuner of v2, but it counts first, second and third guesses apart."""

    def __init__(self, costs: Costs):
        self.costs = costs
        self.steps = 0
        self.kept = [1.0, 1.0, 1.0]
        self.tested = [2.0, 2.0, 2.0]

    def hit(self, width: int) -> float:
        """The chance that one of `width` guesses for the same place is kept."""
        all_wrong = 1.0
        for n in range(width):
            all_wrong *= 1 - self.kept[n] / self.tested[n]
        return 1 - all_wrong

    def speed(self, shape) -> float:
        width, depth = shape
        guesses = sum(width**level for level in range(1, depth + 1))
        tokens = expected_speedup(self.hit(width), depth)
        return tokens / self.costs.step(depth, guesses + 1)

    def choose(self):
        self.steps += 1
        width, depth = max(SHAPES, key=self.speed)
        if depth == 0 and self.steps % TRY_AGAIN == 0:
            return 1, 1
        return width, depth

    def learn(self, tests) -> None:
        for n, good in tests:
            self.kept[n] = FADE * self.kept[n] + good
            self.tested[n] = FADE * self.tested[n] + 1


def shaped_step(context, draft, target, tuner, dice):
    width, depth = tuner.choose()
    tokens, tests = tree_step(context, draft, target, width, depth, dice)
    tuner.learn(tests)
    return tokens
