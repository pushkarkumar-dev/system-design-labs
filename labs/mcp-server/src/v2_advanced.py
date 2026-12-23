"""
v2: the answer is a stream. The connection stays open while the tool runs, and what happens
on the way goes through it as well, one event after the other. The answer is the last one.

What v1 could not do:
- The app sees that the tool is working, and how far it is.
- The app hangs up, and the tool stops. In HTTP, closing the connection is how a client says
  "I don't need this any more".

A tool stops where it waits next. One that computes without ever waiting cannot be stopped
this way, and it also holds up every other call of this server.

What is wrong with v2: a tool cannot ask. The model calls stop_job for the wrong job, and
nine days of work are gone. The app may ask its user before every call, but only the server
knows that this job has been running for nine days.
"""

from __future__ import annotations

import asyncio
import json
from typing import Any, AsyncIterator

from starlette.responses import Response, StreamingResponse

from src import server, v1_http
from src.protocol import notification
from src.v1_http import reply


class Call(server.Call):
    def __init__(self, params: dict[str, Any], events: asyncio.Queue):
        self.params = params
        self.token = params.get("_meta", {}).get("progressToken")  # the app wants to hear about progress
        self.events = events

    async def progress(self, done: int, total: int) -> None:
        if self.token is not None:
            news = {"progressToken": self.token, "progress": done, "total": total}
            self.events.put_nowait(notification("notifications/progress", news))


class Http(v1_http.Http):
    def call_for(self, message: dict[str, Any]) -> Call:
        return Call(message["params"], asyncio.Queue())

    async def handle(self, message: dict[str, Any], call: Call) -> dict[str, Any] | None:
        return await self.server.handle(message, call)

    async def respond(self, message: dict[str, Any]) -> Response:
        """Becomes a stream as soon as there is news. A quick call still gets one JSON object."""
        call = self.call_for(message)
        work = asyncio.create_task(self.handle(message, call))
        work.add_done_callback(lambda _: call.events.put_nowait(None))
        news = await call.events.get()
        if news is None:
            return reply(work.result())
        stream = self.stream(news, call.events, work)
        headers = {"X-Accel-Buffering": "no"}  # asks a proxy to pass on every event at once
        return StreamingResponse(stream, media_type="text/event-stream", headers=headers)

    async def stream(self, news: Any, events: asyncio.Queue, work: asyncio.Task) -> AsyncIterator[str]:
        """Sends what happens on the way, and the answer at the end."""
        try:
            while news is not None:
                yield event(news)
                news = await events.get()
            yield event(work.result())
        finally:
            work.cancel()  # the app has hung up: stop the tool


def event(message: dict[str, Any]) -> str:
    return f"data: {json.dumps(message)}\n\n"
