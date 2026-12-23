"""Stands in for the language model, so a run costs nothing and is the same every time.

A script is a function of the prompt and of nothing else. It has a plan: what it needs to
know, and which tool tells it. It asks for the first thing it does not see in the prompt,
and answers when it sees all of it. So it has the weakness of every real model: what is
not in the prompt, it does not know.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

from src.v1_function_call import END, START


@dataclass
class Need:
    tool: str
    arguments: dict[str, Any]
    seen: str  # when this text is in the prompt, the model knows the result


@dataclass
class Script:
    question: str
    plan: list[list[Need]]  # the needs of one group can be asked for in one reply
    answer: str

    def __call__(self, prompt: str) -> str:
        if self.question not in prompt:
            return answer("How can I help you?", prompt)
        for group in self.plan:
            missing = [need for need in group if need.seen not in prompt]
            if missing:
                return ask_for(missing, prompt)
        return answer(self.answer, prompt)


def ask_for(needs: list[Need], prompt: str) -> str:
    """Asks in the format that the rules in the prompt want: v0 or v1."""
    if START not in prompt:
        [value] = needs[0].arguments.values()
        return f"Thought: I need to know more.\nAction: {needs[0].tool}\nAction Input: {value}"
    calls = [START + json.dumps({"name": n.tool, "arguments": n.arguments}) + END for n in needs]
    return "\n".join(["I need to know more.", *calls])


def answer(text: str, prompt: str) -> str:
    return text if START in prompt else f"Thought: I know enough.\nFinal Answer: {text}"


def lookup(item: str, stock: int, sold: int) -> list[Need]:
    return [
        Need("stock", {"item": item}, f"{item}: {stock} in stock"),
        Need("sales", {"item": item}, f"{item}: {sold} sold a week"),
    ]


def divide(a: int, b: int) -> Need:
    return Need("calculator", {"expression": f"{a} / {b}"}, f"{a} / {b} = {a / b:g}")


LAMPS = Script(
    "How many weeks will the lamps last?",
    [lookup("lamp", 120, 15), [divide(120, 15)]],
    "The lamps will last 8 weeks.",
)

SHOP_ITEMS = [("lamp", 120, 15), ("chair", 45, 9), ("desk", 12, 1)]


def one_by_one(question: str, items: list[tuple[str, int, int]], first: str) -> Script:
    """Stock, sales and a division for every item, one thing after the other."""
    needs = [need for item in items for need in [*lookup(*item), divide(*item[1:])]]
    return Script(question, [[need] for need in needs], first)


# Seven calls of the model, and ten.
FIRST_OF_TWO = one_by_one(
    "What runs out first: lamps or chairs?", SHOP_ITEMS[:2], "The chairs run out first, in 5 weeks."
)
FIRST_GONE = one_by_one(
    "What runs out first: lamps, chairs or desks?", SHOP_ITEMS, "The chairs run out first, in 5 weeks."
)


def after_the_manual(question: str, seen: str, first: str) -> Script:
    """The manual is long. After the first step nobody needs it any more, or so it seems."""
    needs = [Need("manual", {"item": "lamp"}, seen), *lookup("lamp", 120, 15), divide(120, 15)]
    return Script(question, [[need] for need in needs], f"{first} The lamps will last 8 weeks.")


# What it asks for stands at the top of the manual, or at the very end.
WEIGHT = after_the_manual("How heavy is a lamp, and how long will the lamps last?", "weighs 4 kg", "A lamp weighs 4 kg.")
GUARANTEE = after_the_manual(
    "How long is the guarantee, and how long will the lamps last?", "Two years", "The guarantee is two years."
)


def demo_model(prompt: str) -> str:
    """The model behind the server: it knows the questions above, and sums."""
    for script in (LAMPS, FIRST_OF_TWO, FIRST_GONE, WEIGHT, GUARANTEE):
        if script.question in prompt:
            return script(prompt)
    question = re.search(r"^(?:Question|User): (.*)", prompt, re.MULTILINE).group(1)
    expression = re.search(r"[\d(][\d +*/().-]*[\d)]", question)
    if not expression:
        return answer(f"I am a script and know only a few questions. Try: {LAMPS.question}", prompt)
    known = re.search(re.escape(expression[0]) + r" = [^\s\"]+", prompt)
    if not known:
        return ask_for([Need("calculator", {"expression": expression[0]}, "")], prompt)
    return answer(known[0], prompt)
