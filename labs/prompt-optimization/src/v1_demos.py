"""v1: show the model some examples.

Five tickets with the right team go into the prompt, in front of the new ticket.
They show the rules of this shop better than any description. Nothing is trained:
the model reads them again with every call.

v1 takes the first five of the pool.

The problem: another five would have been better, or worse. They help only when
they show rules that the model does not know yet, and the first five are there by
accident.
"""

from .v0_instruction import INSTRUCTION, Prompt

DEMOS = 5


def first_demos(pool, instruction: str = INSTRUCTION) -> Prompt:
    return Prompt(instruction, demos=tuple(pool[:DEMOS]))
