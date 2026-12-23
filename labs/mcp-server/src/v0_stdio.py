"""
v0: the app starts the server as a program of its own and talks to it through a pipe.
One line in, one line out.

Nothing else may ever go into that pipe. The app reads it line by line and takes every line
for a message, so one forgotten print() in a tool breaks the whole conversation.

What is wrong with v0:
- One after the other. A quick call that comes in behind a slow one has to wait for it, and
  so does the message that says "stop, nobody needs this any more".
- One app, one server. A second app starts a second program, on its own computer, and what
  one of the two servers knows, the other one does not.

(The first point is our loop, not the pipe. A server may also start every call at once and
answer in any order: that is what the ids are for.)
"""

from __future__ import annotations

import asyncio
import json
import sys
from typing import Iterable, TextIO

from src.protocol import Refused, parse, refusal
from src.server import Call, Server


def serve(server: Server, lines: Iterable[str], out: TextIO) -> None:
    """Reads one message per line and answers with one line."""
    for line in lines:
        try:
            message = parse(line)
        except Refused as refused:
            answer = refusal({}, refused)
        else:
            answer = asyncio.run(server.handle(message, Call()))
        if answer is not None:
            # dumps() writes a line break inside a text as two signs, \ and n, so this stays one line.
            out.write(json.dumps(answer) + "\n")
            out.flush()


def main(server: Server) -> None:
    pipe = sys.stdout
    sys.stdout = sys.stderr  # from here on, print() writes to our log and not into the pipe
    serve(server, sys.stdin, pipe)
