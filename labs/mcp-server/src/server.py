"""What the server answers, and nothing about how the messages travel.

All four versions use this class. They differ in how a message gets here (v0, v1) and in
what a tool can do while it runs (v2, v3).

A server offers three kinds of things. The difference is who picks them:
- tools: the language model decides to call them
- resources: the app attaches them, like files
- prompts: the user picks them, like a menu
"""

from __future__ import annotations

import sys
import traceback
from dataclasses import dataclass
from pathlib import Path
from string import Formatter
from typing import Any, Awaitable, Callable

from src.protocol import BAD_PARAMS, NO_METHOD, OUR_FAULT, VERSION
from src.protocol import Refused, answer, check, look_at_meta, refusal

# The lists of this server never change, so everybody may keep them for an hour.
KEEP = {"ttlMs": 3_600_000, "cacheScope": "public"}


@dataclass
class Tool:
    function: Callable[..., Awaitable[str]]  # gets the call and the arguments, gives back a text
    schema: dict[str, Any]

    def describe(self) -> dict[str, Any]:
        return {
            "name": self.function.__name__,
            "description": self.function.__doc__,
            "inputSchema": self.schema,
        }


@dataclass
class Text:
    """A resource or a prompt: a text with a name."""

    name: str
    description: str
    text: str


class Call:
    """What a tool can do while it runs. In v0 and v1 that is nothing."""

    async def progress(self, done: int, total: int) -> None:
        """Says how far we are. Nobody hears it before v2."""

    async def ask(self, question: str) -> bool:
        """Asks the user. Before v3 there is no way to do that, so the tool just goes on."""
        return True


class Server:
    def __init__(self, tools: list[Tool], resources: list[Text] = [], prompts: list[Text] = [], folder: Path = Path(".")):
        self.tools = {tool.function.__name__: tool for tool in tools}
        self.resources = {resource.name: resource for resource in resources}
        self.prompts = {prompt.name: prompt for prompt in prompts}
        self.folder = folder.resolve()  # the only place where a tool may read
        self.methods = {
            "server/discover": self.discover,
            "tools/list": self.list_tools,
            "tools/call": self.call_tool,
            "resources/list": self.list_resources,
            "resources/read": self.read_resource,
            "prompts/list": self.list_prompts,
            "prompts/get": self.get_prompt,
        }

    async def handle(self, message: dict[str, Any], call: Call) -> dict[str, Any] | None:
        """One message in, one answer out. A notification gets none."""
        if "id" not in message:
            return None
        params = message["params"]
        try:
            look_at_meta(params)
            method = self.methods.get(message["method"])
            if method is None:
                raise Refused(NO_METHOD, f"no method {message['method']!r}")
            result = await method(params, call)
        except Refused as refused:
            return refusal(message, refused)
        except Exception:
            # The client learns that it was us, and nothing about our files and lines.
            traceback.print_exc(file=sys.stderr)
            return refusal(message, Refused(OUR_FAULT, "something went wrong in the server"))
        return answer(message, result)

    # ---- the methods ----

    async def discover(self, params: dict, call: Call) -> dict:
        can = {"tools": {}, "resources": {}, "prompts": {}}
        return {"supportedVersions": [VERSION], "capabilities": can, **KEEP}

    async def list_tools(self, params: dict, call: Call) -> dict:
        return {"tools": [tool.describe() for tool in self.tools.values()], **KEEP}

    async def call_tool(self, params: dict, call: Call) -> dict:
        tool = pick(self.tools, params.get("name"), "tool")
        arguments = params.get("arguments", {})
        try:
            check(arguments, tool.schema)
            arguments = self.stay_inside(arguments, tool.schema)
            text, failed = await tool.function(call, **arguments), False
        except Refused:
            raise
        except Exception as error:
            # Not an error of the protocol: the model reads this and can correct itself.
            text, failed = str(error), True
        return {"content": [{"type": "text", "text": text}], "isError": failed}

    def stay_inside(self, arguments: dict[str, Any], schema: dict[str, Any]) -> dict[str, Any]:
        """Every argument that the schema calls a path has to lie in our folder. The tool gets
        the real place, after ".." and links, and never the text that the model wrote."""
        checked = dict(arguments)
        for name, value in arguments.items():
            if schema["properties"][name].get("format") == "path":
                real = (self.folder / value).resolve()
                if not real.is_relative_to(self.folder):
                    raise ValueError(f"{value} is outside the folder of this server")
                checked[name] = real
        return checked

    async def list_resources(self, params: dict, call: Call) -> dict:
        found = [{"uri": r.name, "name": r.description, "mimeType": "text/plain"} for r in self.resources.values()]
        return {"resources": found, **KEEP}

    async def read_resource(self, params: dict, call: Call) -> dict:
        resource = pick(self.resources, params.get("uri"), "resource")
        return {"contents": [{"uri": resource.name, "mimeType": "text/plain", "text": resource.text}], **KEEP}

    async def list_prompts(self, params: dict, call: Call) -> dict:
        found = [
            {"name": p.name, "description": p.description, "arguments": [{"name": name, "required": True} for name in blanks(p.text)]}
            for p in self.prompts.values()
        ]
        return {"prompts": found, **KEEP}

    async def get_prompt(self, params: dict, call: Call) -> dict:
        prompt = pick(self.prompts, params.get("name"), "prompt")
        given = params.get("arguments", {})
        for name in blanks(prompt.text):
            if name not in given:
                raise Refused(BAD_PARAMS, f"the argument {name!r} is missing")
        text = prompt.text.format(**given)
        return {"messages": [{"role": "user", "content": {"type": "text", "text": text}}]}


def pick(things: dict[str, Any], name: Any, kind: str) -> Any:
    if name not in things:
        raise Refused(BAD_PARAMS, f"no {kind} {name!r}")
    return things[name]


def blanks(text: str) -> list[str]:
    """The names in curly brackets."""
    return [name for _, name, _, _ in Formatter().parse(text) if name]
