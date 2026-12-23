"""
v1: the model marks a call with a tag and writes it as JSON.

    <tool_call>{"name": "stock", "arguments": {"item": "lamp"}}</tool_call>

Open models such as Qwen3 are trained to write exactly this. Behind an API the server
reads it for you and hands you a field called `tool_calls`.

What v0 could not do:
- A reply with a call in it is never the answer, whatever else the model writes.
- A JSON parser reads the call. The arguments have names and types, and we check them.
- A call that is broken or does not fit goes back to the model, not to the customer.

What is wrong with v1: the tools run inside our own program, one after the other. A
tool that never comes back stops the agent for good, and one that crashes ends it.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Callable

from src.meter import Meter, Stopped

START, END = "<tool_call>", "</tool_call>"

RULES = """\
You help in a shop. You can use tools:
<tools>
{tools}
</tools>
For each call write one JSON object between tags:
<tool_call>{{"name": "...", "arguments": {{...}}}}</tool_call>
Several calls in one reply are allowed. Without a call, your text is the answer.
"""


@dataclass
class Tool:
    function: Callable[..., str]
    parameters: dict[str, Any]  # JSON Schema: what the arguments have to look like

    @property
    def name(self) -> str:
        return self.function.__name__

    def as_json(self) -> str:
        return json.dumps(
            {"name": self.name, "description": self.function.__doc__, "parameters": self.parameters}
        )


class Agent:
    def __init__(
        self,
        tools: list[Tool],
        model: Callable[[str], str],
        max_steps: int = 10,
        meter: Meter | None = None,
    ):
        self.tools = {tool.name: tool for tool in tools}
        self.model = model
        self.max_steps = max_steps
        self.meter = meter or Meter()
        self.rules = RULES.format(tools="\n".join(tool.as_json() for tool in tools))

    def run(self, question: str) -> str:
        messages = [self.rules, f"User: {question}"]
        for _ in range(self.max_steps):
            reply = self.meter.ask(self.model, self.prompt(messages))
            reply, calls = find_calls(reply)
            if not calls:
                return reply
            results = [self.call(text) for text in calls]
            messages.append(as_step(reply, results))
        raise Stopped(f"no answer after {self.max_steps} steps")

    def prompt(self, messages: list[str]) -> str:
        return "\n".join(messages)

    def call(self, text: str) -> str:
        """From the text of one call to its result. Every mistake goes back to the model."""
        try:
            tool, arguments = self.read(text)
            return tool.function(**arguments)
        except Exception as error:
            return f"ERROR: {error}"

    def read(self, text: str) -> tuple[Tool, dict[str, Any]]:
        """A parser, not a regex: there is an object inside the object."""
        call, _ = json.JSONDecoder().raw_decode(text.lstrip())
        if not isinstance(call, dict) or "name" not in call:
            raise ValueError('a call needs a "name" and "arguments"')
        tool = self.tools.get(call["name"])
        if tool is None:
            raise ValueError(f"no tool {call['name']!r}, there are: {', '.join(self.tools)}")
        arguments = call.get("arguments", {})
        check(arguments, tool.parameters)
        return tool, arguments


def find_calls(reply: str) -> tuple[str, list[str]]:
    """The calls in a reply, still as text. What the model wrote behind its last call
    is cut off: the results are not there yet, so it can only be a guess."""
    calls = reply.split(START)[1:]
    if calls and END in reply:
        reply = reply[: reply.rindex(END) + len(END)]
    return reply, calls


def as_step(reply: str, results: list[str]) -> str:
    """A reply and its results stay together. A result is written as JSON, so it is always
    one line: a line break inside it cannot look like the next message."""
    lines = [f"Tool: {json.dumps(result, ensure_ascii=False)}" for result in results]
    return "\n".join([f"Assistant: {reply}", *lines])


TYPES = {"string": str, "integer": int, "number": (int, float), "boolean": bool}


def check(arguments: Any, schema: dict[str, Any]) -> None:
    """The part of JSON Schema that this lab needs: names, required ones, simple types."""
    if not isinstance(arguments, dict):
        raise ValueError("the arguments have to be a JSON object")
    known = schema["properties"]
    for name in schema.get("required", []):
        if name not in arguments:
            raise ValueError(f"the argument {name!r} is missing")
    for name, value in arguments.items():
        if name not in known:
            raise ValueError(f"no argument {name!r}, there are: {', '.join(known)}")
        wanted = known[name]["type"]
        # In Python, True is also the number 1. In JSON it is not.
        fits = isinstance(value, TYPES[wanted]) and (wanted == "boolean" or not isinstance(value, bool))
        if not fits:
            raise ValueError(f"the argument {name!r} has to be of type {wanted}, not {json.dumps(value)}")
