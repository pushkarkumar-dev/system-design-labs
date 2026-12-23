"""Dice for a proof.

A test with random numbers can only say "looks about right". This runs the real
code once for EVERY way the dice can fall and adds up the chances. What comes
out is not an estimate, it is the exact distribution.
"""

from collections import defaultdict


def all_outcomes(run):
    """run(dice) returns something hashable. Gives {outcome: its chance}."""
    chances = defaultdict(float)
    open_paths = [[]]
    while open_paths:
        dice = GivenDice(open_paths.pop(), open_paths)
        outcome = run(dice)
        chances[outcome] += dice.weight
    return dict(chances)


class GivenDice:
    """Repeats the rolls it was given. At a new roll it takes the first side and
    puts every other side on the list for later."""

    def __init__(self, given, open_paths):
        self.given = given
        self.open_paths = open_paths
        self.rolls = []
        self.weight = 1.0

    def roll(self, sides):
        sides = [(value, chance) for value, chance in sides if chance > 1e-15]
        n = len(self.rolls)
        if n < len(self.given):
            side = self.given[n]
        else:
            side = 0
            for other in range(1, len(sides)):
                self.open_paths.append(self.rolls + [other])
        self.rolls.append(side)
        value, chance = sides[side]
        self.weight *= chance
        return value

    def chance(self, p):
        p = min(1.0, float(p))
        return self.roll([(True, p), (False, 1 - p)])

    def pick(self, chances):
        return self.roll(list(enumerate(chances.tolist())))


class Remembered:
    """A proof asks a model the same questions thousands of times. This asks once."""

    def __init__(self, model):
        self.model = model
        self.answers = {}

    def __call__(self, tokens, parents=None):
        question = (tuple(tokens), tuple(parents or ()))
        if question not in self.answers:
            self.answers[question] = self.model(tokens, parents)
        return self.answers[question]
