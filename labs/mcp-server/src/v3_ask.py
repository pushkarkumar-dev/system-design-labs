"""
v3: a tool can ask the user and wait for a yes. How, if every message is on its own?

The server does not call the app. It ends the call with a question instead of a result. The
app shows the question to its user and then sends the whole call once more, now with the
user's answer in it. So the tool starts again from its first line, and this time ask() finds
the answer that it needs.

While the user is thinking, the server remembers nothing. That may take a second or a week,
the server may be started again, and the second call may reach another copy of it.

Everything that the server has to know about its question travels with the message, as a seal
("requestState"). It fits one question about one call. If the job was started again in the
meantime, run 7 has become run 8, the question is another one, and the old yes counts for
nothing. All copies of a server need the same secret, or they do not accept each other's seals.

What the seal does not prove: that a human said yes. An app that wants to cheat can say so
by itself.

One question for each call. For a second one, the first answer would have to travel in the
seal too, because the app only sends the newest.
"""

from __future__ import annotations

import asyncio
import hmac
import json
from typing import Any

from src import v2_advanced
from src.protocol import CLIENT_CANNOT, Refused, answer
from src.server import Server
from src.v1_http import same


class Question(BaseException):
    """Ends the call with a question. Not an Exception, so that a tool that catches all of
    its errors does not catch this one."""

    def __init__(self, text: str, seal: str):
        self.result = {
            "resultType": "input_required",
            "inputRequests": {
                "sure": {
                    "method": "elicitation/create",
                    "params": {"mode": "form", "message": text, "requestedSchema": {"type": "object", "properties": {}}},
                }
            },
            "requestState": seal,
        }


class Call(v2_advanced.Call):
    def __init__(self, params: dict[str, Any], events: asyncio.Queue, secret: bytes):
        super().__init__(params, events)
        self.secret = secret

    async def ask(self, question: str) -> bool:
        """True if the user said yes to exactly this question."""
        self.can_the_app_ask()
        seal = self.seal(question)
        said = self.params.get("inputResponses", {}).get("sure")
        if said and same(self.params.get("requestState", ""), seal):
            return said.get("action") == "accept"
        raise Question(question, seal)

    def seal(self, question: str) -> str:
        """Nobody can make this without the secret. It fits one question about one call."""
        text = json.dumps([self.params["name"], self.params.get("arguments"), question], sort_keys=True)
        return hmac.new(self.secret, text.encode(), "sha256").hexdigest()

    def can_the_app_ask(self) -> None:
        can = self.params["_meta"]["io.modelcontextprotocol/clientCapabilities"].get("elicitation")
        if can is None or (can and "form" not in can):  # {} means forms too
            need = {"requiredCapabilities": {"elicitation": {"form": {}}}}
            raise Refused(CLIENT_CANNOT, "this tool has to ask the user, and the app cannot do that", need)


class Http(v2_advanced.Http):
    def __init__(self, server: Server, secret: bytes, **more: Any):
        super().__init__(server, **more)
        self.secret = secret

    def call_for(self, message: dict[str, Any]) -> Call:
        return Call(message["params"], asyncio.Queue(), self.secret)

    async def handle(self, message: dict[str, Any], call: Call) -> dict[str, Any] | None:
        try:
            return await super().handle(message, call)
        except Question as question:
            return answer(message, question.result)
