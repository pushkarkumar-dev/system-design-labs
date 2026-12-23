"""Support tickets of an invented online shop, and the team that takes care of them.

Half of the teams are what you would expect: an invoice goes to billing. The
other half are rules of this shop: a refund goes to returns, not to billing.
Nobody outside can know them, a language model neither. It needs examples.
"""

from __future__ import annotations

import random
from dataclasses import dataclass

TEAMS = ("billing", "shipping", "returns", "account")


@dataclass(frozen=True)
class Example:
    ticket: str
    team: str


@dataclass(frozen=True)
class Data:
    """Four piles. No ticket is in two of them."""

    pool: list[Example]  # may go into the prompt
    validation: list[Example]  # to compare prompts with each other
    test: list[Example]  # for one look at the winner, at the end
    hidden: list[Example]  # to find out the truth. Real life does not have this pile


# topic: the team, and what people write about it. The last line of each topic
# avoids the usual word. Some people do that, and no example will help with them.
TOPICS = {
    # what you would expect
    "invoice": (
        "billing",
        [
            "The invoice shows the wrong price for my {thing}.",
            "Please send me the invoice for the {thing}.",
            "You took the money for my {thing} twice.",
        ],
    ),
    "parcel": (
        "shipping",
        [
            "Where is the parcel with my {thing}?",
            "The parcel with the {thing} went to my neighbour.",
            "My {thing} is three days late.",
        ],
    ),
    "password": (
        "account",
        [
            "I forgot my password and cannot order the {thing}.",
            "The password mail does not arrive, I want my {thing}.",
            "I cannot sign in to buy a {thing}.",
        ],
    ),
    "exchange": (
        "returns",
        [
            "I want to exchange my {thing}.",
            "Can I exchange the {thing} for a bigger one?",
            "The {thing} is too small for me.",
        ],
    ),
    # the rules of this shop
    "refund": (
        "returns",
        [
            "When do I get the refund for my {thing}?",
            "The refund for the {thing} is too low.",
            "I want my money back for the {thing}.",
        ],
    ),
    "address": (
        "shipping",
        [
            "I moved, please change the address for my {thing}.",
            "The address on the order for the {thing} is wrong.",
            "Send the {thing} to my office, not to my home.",
        ],
    ),
    "voucher": (
        "account",
        [
            "The voucher does not work for the {thing}.",
            "I got a voucher, can I use it for a {thing}?",
            "The code for ten percent off the {thing} fails.",
        ],
    ),
    "customs": (
        "billing",
        [
            "The customs office has my {thing}.",
            "The customs form for the {thing} is missing.",
            "My {thing} is stuck at the border.",
        ],
    ),
}
THINGS = "kettle lamp jacket backpack tent blanket radio clock chair mirror teapot scarf".split()


def tickets(count: int, seed: int) -> list[Example]:
    """Different tickets. The order number makes each one different."""
    dice = random.Random(seed)
    numbers = dice.sample(range(10_000, 100_000), count)
    found = []
    for number in numbers:
        team, sentences = TOPICS[dice.choice(list(TOPICS))]
        # Four people out of ten use the first sentence, four the second one.
        sentence = dice.choices(sentences, weights=[4, 4, 2])[0]
        found.append(Example(f"Order {number}: " + sentence.format(thing=dice.choice(THINGS)), team))
    return found


def shop(seed: int = 0, pool=20, validation=40, test=100, hidden=1000) -> Data:
    every = tickets(pool + validation + test + hidden, seed)
    piles = []
    for size in (pool, validation, test, hidden):
        piles.append(every[:size])
        every = every[size:]
    return Data(*piles)
