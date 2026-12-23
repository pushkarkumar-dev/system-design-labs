"""
v0: the model writes "Action: stock", and we look for these words.

An agent is a loop. The model can only write text. Our code reads the text, does
what it asks for, writes the result under it, and sends everything again.

What is wrong with v0: a call is only words. With one space too many we do not see
it, and the customer gets it as the answer. And a model that goes on writing can
make up the result too: nothing here can tell it from a real one.
"""

from __future__ import annotations

import re
from typing import Callable

from src.meter import Meter, Stopped

ACTION = re.compile(r"Action: *(\w+) *\nAction Input: *(.*)", re.IGNORECASE)
ANSWER = re.compile(r"Final Answer: *(.+)", re.IGNORECASE | re.DOTALL)

RULES = """\
You help in a shop. You can use these tools:
{tools}

Write exactly this, and then wait:
Thought: what you need to know
Action: the name of one tool
Action Input: what to give it

You get a line that starts with "Observation:". When you know enough, write:
Final Answer: your answer
"""


class Agent:
    def __init__(
        self,
        tools: list[Callable[[str], str]],
        model: Callable[[str], str],
        max_steps: int = 10,
        meter: Meter | None = None,
    ):
        self.tools = {tool.__name__: tool for tool in tools}
        self.model = model
        self.max_steps = max_steps
        self.meter = meter or Meter()
        self.rules = RULES.format(tools="\n".join(f"{t.__name__}: {t.__doc__}" for t in tools))

    def run(self, question: str) -> str:
        prompt = f"{self.rules}\nQuestion: {question}\n"
        for _ in range(self.max_steps):
            reply = self.meter.ask(self.model, prompt)
            answer = ANSWER.search(reply)
            if answer:
                return answer.group(1).strip()
            action = ACTION.search(reply)
            if not action:
                return reply
            result = self.call(*action.groups())
            prompt += f"{reply}\nObservation: {result}\n"
        raise Stopped(f"no answer after {self.max_steps} steps")

    def call(self, name: str, text: str) -> str:
        """Runs a tool. An error is a result too: the model can read it and try again."""
        if name not in self.tools:
            return f"ERROR: no tool {name!r}, there are: {', '.join(self.tools)}"
        try:
            return self.tools[name](text)
        except Exception as error:
            return f"ERROR: {error}"
