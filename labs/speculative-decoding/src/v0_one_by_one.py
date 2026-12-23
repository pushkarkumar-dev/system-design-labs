"""v0: one by one. Every token costs one call of the big model.

The model reads the text and gives the chances for the next token. One token is
drawn and added to the text, and the model reads again.

This is right, and it is what the other versions have to match: the same chances
for every text.

The problem: a call takes nearly the same time for one new token as for ten,
because most of it goes into reading the weights from memory. v0 always asks for
one.
"""


def one_by_one(context, target, dice):
    chances = target(context)[-1]
    return [dice.pick(chances)]
