"""v0: tell the model what to do.

    Which team takes care of this ticket? billing, shipping, returns or account.

    Ticket: Order 48213: When do I get the refund for my lamp?
    Team:

The problem: some rules exist only in this shop. A refund goes to returns here.
The model cannot know that and says billing, every time.
"""

from __future__ import annotations

from dataclasses import dataclass

from .tickets import Example

INSTRUCTION = "Which team takes care of this ticket? Answer with one word: billing, shipping, returns or account."


@dataclass(frozen=True)
class Prompt:
    instruction: str = INSTRUCTION
    demos: tuple[Example, ...] = ()

    def text(self, ticket: str) -> str:
        parts = [self.instruction]
        for demo in self.demos:
            parts.append(f"Ticket: {demo.ticket}\nTeam: {demo.team}")
        parts.append(f"Ticket: {ticket}\nTeam:")
        return "\n\n".join(parts)


def answer(llm, prompt: Prompt, ticket: str) -> str:
    """One call. The first word is the answer."""
    words = llm(prompt.text(ticket)).split()
    return words[0].strip(".,:").lower() if words else ""


def score(llm, prompt: Prompt, examples) -> float:
    """The share of right answers. One call for each example.

    A call that fails is not a wrong answer. So nothing is caught here.
    """
    right = 0
    for example in examples:
        said = answer(llm, prompt, example.ticket)
        right += said == example.team
    return right / len(examples)
