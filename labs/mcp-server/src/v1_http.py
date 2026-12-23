"""
v1: the server is a program on its own, with one address. Every message is a POST to that
address, and the answer is the reply to it. MCP calls this "Streamable HTTP".

What v0 could not do:
- A slow call holds up nobody. Every message has its own connection.
- Any number of apps share one server.

But an address is open to everybody who can reach it, so there is a check at the door. That
includes the browser on the same computer: any web page may try to send something to
127.0.0.1. The browser says in "Origin" which page it is, so we can refuse it.

What is wrong with v1: while a tool runs, the line is silent. The app cannot see whether the
tool works or hangs, and when it gives up and closes the connection, the tool works on.
"""

from __future__ import annotations

import base64
import hmac
from typing import Any, Iterable, Mapping

from starlette.applications import Starlette
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from src.protocol import HEADERS_DIFFER, MCP, NO_METHOD, VERSION, Refused, parse, refusal
from src.server import Call, Server


class Http:
    def __init__(self, server: Server, token: str | None = None, origins: Iterable[str] = ()):
        self.server = server
        self.token = token  # without one, everybody may call
        self.origins = set(origins)  # the web pages that may call us
        self.app = Starlette(routes=[Route("/mcp", self.post, methods=["POST"])])

    async def post(self, request: Request) -> Response:
        """One POST is one message."""
        self.check_door(request.headers)
        message = {}
        try:
            message = parse(await request.body())
            compare(request.headers, message)
        except Refused as refused:
            return reply(refusal(message, refused))
        return await self.respond(message)

    async def respond(self, message: dict[str, Any]) -> Response:
        """Waits until the tool is done, then sends one JSON object."""
        answer = await self.server.handle(message, Call())
        return reply(answer)

    def check_door(self, headers: Mapping[str, str]) -> None:
        origin = headers.get("origin")
        if origin is not None and origin not in self.origins:
            raise HTTPException(403, "this web page may not call this server")
        if self.token is not None and not same(headers.get("authorization", ""), f"Bearer {self.token}"):
            raise HTTPException(401, "wrong token", {"WWW-Authenticate": "Bearer"})


def reply(answer: dict[str, Any] | None) -> Response:
    if answer is None:
        return Response(status_code=202)  # a notification: we have it, and there is no answer
    if "error" not in answer:
        return JSONResponse(answer)
    return JSONResponse(answer, 404 if answer["error"]["code"] == NO_METHOD else 400)


def same(a: str, b: str) -> bool:
    """Compares two secrets and always takes the same time, so that nobody can measure how much was right."""
    return hmac.compare_digest(a.encode(), b.encode())


def compare(headers: Mapping[str, str], message: dict[str, Any]) -> None:
    """The headers repeat parts of the message, so that a gateway can sort and refuse calls
    without reading them. If the two differ, the gateway has allowed something else than we
    would run."""
    if "id" not in message:
        return  # a notification does not need them
    params, method = message["params"], message["method"]
    said = {
        "MCP-Protocol-Version": params.get("_meta", {}).get(MCP + "protocolVersion"),
        "Mcp-Method": method,
    }
    if method in ("tools/call", "prompts/get"):
        said["Mcp-Name"] = params.get("name")
    if method == "resources/read":
        said["Mcp-Name"] = params.get("uri")
    for name, value in said.items():
        header = plain(headers.get(name))
        if header != value:
            raise Refused(HEADERS_DIFFER, f"{name} is {header!r}, but the message says {value!r}. This server speaks {VERSION}")


def plain(header: str | None) -> str | None:
    """A header can only carry simple letters. Other names are packed as base64."""
    if header and header.startswith("=?base64?") and header.endswith("?="):
        return base64.b64decode(header[9:-2]).decode()
    return header
