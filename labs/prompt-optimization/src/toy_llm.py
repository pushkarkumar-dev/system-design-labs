"""A toy language model that really reads the prompt.

A real model is better with good examples in the prompt, and worse with bad ones.
This one is too, and we can see why. For every ticket it does this:

  1. Is there an example that shares an important word with the ticket? Then it
     gives the same answer as the example that shares the most.
  2. If not, it goes by its own idea of the words. "invoice" sounds like billing.
     "refund" sounds like billing too, but in this shop that is wrong.

It writes its own name for a team when the prompt does not mention the right one:
"payments" instead of "billing".

Exact numbers from this model say nothing about real ones. How far a score is
from the truth does: that comes from counting, not from the model.
"""

import re
from functools import cache

from .tickets import THINGS

LITTLE = set(
    "i my me a an the and or not to for of at on in it is does do had got get can cannot with who when where "
    "what please you your want one order".split()
)

IDEAS = {
    "billing": "invoice price money refund voucher code percent",
    "shipping": "parcel neighbour late send days customs border",
    "returns": "exchange bigger small back",
    "account": "password mail sign address",
}
OTHER_NAMES = {"billing": "payments", "shipping": "delivery", "returns": "exchanges", "account": "login"}


def toy_llm(prompt: str) -> str:
    *before, last = prompt.split("Ticket: ")
    ticket = important(last)
    team = like_an_example(ticket, before[1:]) or own_idea(ticket)
    known = "".join(before)
    return f" {team}" if team in known else f" {OTHER_NAMES[team]}"


def like_an_example(ticket, demos):
    """The answer of the example that shares the most words. None if none does."""
    best, shared_by_best = None, 0
    for demo in demos:
        text, _, team = demo.partition("\nTeam: ")
        shared = len(ticket & important(text))
        if shared > shared_by_best:
            best, shared_by_best = team.strip(), shared
    return best


def own_idea(ticket):
    votes = {team: len(ticket & set(words.split())) for team, words in IDEAS.items()}
    return max(votes, key=votes.get)


@cache
def important(text: str) -> set[str]:
    """The words that say something. It knows that a kettle is only a thing to buy."""
    return set(re.findall(r"[a-z]+", text.lower())) - LITTLE - set(THINGS) - {"team"}
