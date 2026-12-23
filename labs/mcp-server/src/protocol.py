"""The part of the Model Context Protocol that this lab speaks, version 2026-07-28.

Every message is one JSON object, in the shape of JSON-RPC 2.0:

    a request       {"id": 1, "method": "tools/call", "params": {...}}     wants an answer
    its answer      {"id": 1, "result": {...}}  or  {"id": 1, "error": {...}}
    a notification  {"method": "notifications/progress", "params": {...}}  wants none

There is no greeting. Until 2025 a client had to say "initialize" first, and the server had
to remember what it said. Now every request says in "_meta" which version it speaks and
what its client can do. So a server does not have to remember anything about its clients.
"""

from __future__ import annotations

import json
from typing import Any

VERSION = "2026-07-28"
MCP = "io.modelcontextprotocol/"  # stands in front of the names that MCP puts into "_meta"

NOT_JSON = -32700
NO_REQUEST = -32600
NO_METHOD = -32601
BAD_PARAMS = -32602
OUR_FAULT = -32603
HEADERS_DIFFER = -32020
CLIENT_CANNOT = -32021
OTHER_VERSION = -32022


class Refused(Exception):
    """This message gets an error as its answer."""

    def __init__(self, code: int, message: str, data: Any = None):
        super().__init__(message)
        self.error = {"code": code, "message": message}
        if data is not None:
            self.error["data"] = data


def parse(text: str | bytes) -> dict[str, Any]:
    """The message in a text, if it is one."""
    try:
        message = json.loads(text)
    except ValueError:
        raise Refused(NOT_JSON, "this is not JSON") from None
    if not isinstance(message, dict) or not isinstance(message.get("method"), str):
        raise Refused(NO_REQUEST, "a message is a JSON object with a method")
    if "id" in message and type(message["id"]) not in (int, str):
        raise Refused(NO_REQUEST, "the id has to be a number or a text")
    if not isinstance(message.setdefault("params", {}), dict):
        raise Refused(BAD_PARAMS, "params has to be a JSON object")
    return message


def look_at_meta(params: dict[str, Any]) -> None:
    """Does the client speak our version, and does it say what it can do?"""
    meta = params.get("_meta", {})
    version = meta.get(MCP + "protocolVersion")
    if version is None or not isinstance(meta.get(MCP + "clientCapabilities"), dict):
        # An old client reads this too, and it cannot know why we say no.
        raise Refused(BAD_PARAMS, f"_meta has to name the version and the capabilities. This server speaks {VERSION}")
    if version != VERSION:
        raise Refused(OTHER_VERSION, "Unsupported protocol version", {"supported": [VERSION], "requested": version})


def answer(message: dict[str, Any], result: dict[str, Any]) -> dict[str, Any]:
    who = {MCP + "serverInfo": {"name": "lab-server", "version": "1.0.0"}}
    return {"jsonrpc": "2.0", "id": message["id"], "result": {"resultType": "complete", **result, "_meta": who}}


def refusal(message: dict[str, Any], refused: Refused) -> dict[str, Any]:
    """Without an id if there is none: then nobody could read the message."""
    number = {"id": message["id"]} if "id" in message else {}
    return {"jsonrpc": "2.0", **number, "error": refused.error}


def notification(method: str, params: dict[str, Any]) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "method": method, "params": params}


def request(number: int, method: str, params: dict[str, Any], can: dict[str, Any], token: Any = None) -> dict[str, Any]:
    """What a client sends. With a token, it wants to hear about the progress."""
    meta = {
        MCP + "protocolVersion": VERSION,
        MCP + "clientInfo": {"name": "lab-client", "version": "1.0.0"},
        MCP + "clientCapabilities": can,
    }
    if token is not None:
        meta["progressToken"] = token
    return {"jsonrpc": "2.0", "id": number, "method": method, "params": {**params, "_meta": meta}}


TYPES = {"string": str, "integer": int, "number": (int, float), "boolean": bool}


def check(arguments: Any, schema: dict[str, Any]) -> None:
    """The part of JSON Schema that this lab needs: names, required ones, simple types."""
    if not isinstance(arguments, dict):
        raise ValueError("the arguments have to be a JSON object")
    known = schema.get("properties", {})
    for name in schema.get("required", []):
        if name not in arguments:
            raise ValueError(f"the argument {name!r} is missing")
    for name, value in arguments.items():
        if name not in known:
            raise ValueError(f"no argument {name!r}, there are: {', '.join(known) or 'none'}")
        wanted = known[name]["type"]
        # In Python, True is also the number 1. In JSON it is not.
        fits = isinstance(value, TYPES[wanted]) and (wanted == "boolean" or not isinstance(value, bool))
        if not fits:
            raise ValueError(f"the argument {name!r} has to be of type {wanted}, not {json.dumps(value)}")
