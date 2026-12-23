"""The other side: what an app does to talk to such a server.

The app sits between the user, the language model and the server. The model says which tool
it wants, the app sends the call and hands the result back to the model.
"""

from __future__ import annotations

import base64
import json
import subprocess
from subprocess import PIPE
from typing import Any, Callable
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from src.protocol import VERSION, request

ROUNDS = 10  # questions of a server for one call, then we stop answering


class Failed(Exception):
    """The server answered with an error."""

    def __init__(self, error: dict[str, Any]):
        super().__init__(error["message"])
        self.code = error["code"]
        self.data = error.get("data")


class Client:
    """Numbers the requests, says in each of them what this app can do, and answers questions."""

    def __init__(
        self,
        send: Callable[[dict, Callable[[dict], None]], dict],  # one message out, its answer back
        user: Callable[[str], bool] | None = None,  # gets a question, says yes or no
        hear: Callable[[dict], None] | None = None,  # gets the progress of a call
    ):
        self.send, self.user, self.hear = send, user, hear
        self.number = 0

    def call(self, method: str, **params: Any) -> dict[str, Any]:
        can = {"elicitation": {"form": {}}} if self.user else {}
        for _ in range(ROUNDS):
            self.number += 1
            token = self.number if self.hear else None
            reply = self.send(request(self.number, method, params, can, token), self.hear)
            if "error" in reply:
                raise Failed(reply["error"])
            result = reply["result"]
            if result.get("resultType") != "input_required":
                return result
            # The server asks first. We answer and send everything once more, with a new number.
            params["inputResponses"] = {name: self.show(asked) for name, asked in result["inputRequests"].items()}
            params["requestState"] = result["requestState"]
        raise Failed({"code": 0, "message": f"the server has asked {ROUNDS} times"})

    def show(self, asked: dict[str, Any]) -> dict[str, Any]:
        yes = self.user(asked["params"]["message"])
        return {"action": "accept", "content": {}} if yes else {"action": "decline"}

    def tool(self, name: str, **arguments: Any) -> str:
        """Calls a tool and gives back its text, as the model would read it."""
        return self.call("tools/call", name=name, arguments=arguments)["content"][0]["text"]


class Pipe:
    """For v0: the server is our child. One line out, one line back."""

    def __init__(self, command: list[str], **more: Any):
        self.child = subprocess.Popen(command, stdin=PIPE, stdout=PIPE, text=True, **more)

    def __call__(self, message: dict, hear: Callable[[dict], None]) -> dict:
        self.write(message)
        return self.read()

    def write(self, message: dict) -> None:
        self.child.stdin.write(json.dumps(message) + "\n")
        self.child.stdin.flush()

    def read(self) -> dict:
        return json.loads(self.child.stdout.readline())

    def close(self) -> None:
        """A server ends when nobody can write to it any more."""
        self.child.stdin.close()
        self.child.wait(timeout=10)
        self.child.stdout.close()


class Post:
    """For v1 to v3: every message is a POST to one address."""

    def __init__(self, url: str, token: str | None = None, patience: float = 60):
        self.url, self.token, self.patience = url, token, patience

    def __call__(self, message: dict, hear: Callable[[dict], None]) -> dict:
        try:
            reply = urlopen(Request(self.url, json.dumps(message).encode(), self.headers(message)), timeout=self.patience)
        except HTTPError as error:
            reply = error  # has a body like every other reply
        with reply:
            if reply.headers.get_content_type() != "text/event-stream":
                return json.load(reply)
            for line in reply:
                if line.startswith(b"data: "):
                    event = json.loads(line[6:])
                    if "id" in event:
                        return event
                    hear(event["params"])
        raise ConnectionError("the server hung up before the answer")

    def headers(self, message: dict) -> dict[str, str]:
        params = message["params"]
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "MCP-Protocol-Version": VERSION,
            "Mcp-Method": message["method"],
        }
        name = params.get("name") or params.get("uri")
        if name:
            simple = name.isascii() and name.isprintable() and name == name.strip()
            headers["Mcp-Name"] = name if simple else f"=?base64?{base64.b64encode(name.encode()).decode()}?="
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        return headers
