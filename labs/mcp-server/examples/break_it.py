"""Breaks all four versions in the same ways and prints what happens.

    python examples/break_it.py              the whole table
    python examples/break_it.py hang_up v2   one cell of it
"""

from __future__ import annotations

import asyncio
import contextlib
import http.client
import io
import json
import os
import sys
import threading
import time
from pathlib import Path
from typing import Callable, Iterator

import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src import v0_stdio, v1_http, v2_advanced, v3_ask
from src.client import Client, Failed, Post
from src.cluster import GPUS, Cluster, Job, serve_cluster
from src.protocol import notification, request
from src.server import Server

LOGS = Path(__file__).resolve().parent / "logs"
SECRET = b"the same for all copies"


# ---- one server and a way to reach it ----


class Wire:
    """v0 in a thread, behind two real pipes."""

    def __init__(self, server: Server):
        there, self.out = os.pipe()
        self.back, here = os.pipe()
        self.out, self.back = open(self.out, "w"), open(self.back)
        lines, answers = open(there), open(here, "w")

        def run() -> None:
            with lines, answers:
                v0_stdio.serve(server, lines, answers)

        self.thread = threading.Thread(target=run)
        self.thread.start()

    def __call__(self, message: dict, hear: Callable | None) -> dict:
        self.write(message)
        return self.read()

    def write(self, message: dict) -> None:
        self.out.write(json.dumps(message) + "\n")
        self.out.flush()

    def read(self) -> dict:
        return json.loads(self.back.readline())

    def close(self) -> None:
        self.out.close()
        self.thread.join()
        self.back.close()


def build(version: str, server: Server, secret: bytes = SECRET, **more) -> v1_http.Http:
    if version == "v1":
        return v1_http.Http(server, **more)
    if version == "v2":
        return v2_advanced.Http(server, **more)
    return v3_ask.Http(server, secret, **more)


@contextlib.contextmanager
def running(app: Callable) -> Iterator[str]:
    """The app behind a real port of this computer. Gives the address."""
    web = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=0, log_level="error"))
    thread = threading.Thread(target=web.run)
    thread.start()
    while not web.started:
        time.sleep(0.01)
    try:
        yield f"http://127.0.0.1:{web.servers[0].sockets[0].getsockname()[1]}/mcp"
    finally:
        web.should_exit = True
        thread.join()


@contextlib.contextmanager
def connect(version: str, cluster: Cluster) -> Iterator[Callable]:
    """A server for this cluster, and the function that sends a message to it."""
    server = serve_cluster(cluster, LOGS)
    if version == "v0":
        wire = Wire(server)
        try:
            yield wire
        finally:
            wire.close()
    else:
        with running(build(version, server).app) as url:
            yield Post(url)


def cluster(pace: float = 0.05) -> Cluster:
    return Cluster(lambda gpu: asyncio.sleep(pace))


def until(ready: Callable[[], bool], limit: float = 20) -> None:
    end = time.monotonic() + limit
    while not ready():
        if time.monotonic() > end:
            raise TimeoutError("waited too long")
        time.sleep(0.005)


# ---- the events ----


def overtake(version: str) -> str:
    """check_gpus takes long. Right behind it comes a quick call."""
    c, order = cluster(), []
    slow = request(1, "tools/call", {"name": "check_gpus"}, {})
    quick = request(2, "tools/call", {"name": "jobs"}, {})
    with connect(version, c) as send:
        if version == "v0":
            send.write(slow)
            send.write(quick)
            order = [send.read()["id"], send.read()["id"]]
        else:
            first = threading.Thread(target=lambda: order.append(send(slow, None)["id"]))
            first.start()
            until(lambda: c.tested > 0)
            order.append(send(quick, None)["id"])
            first.join()
    return "the quick answer comes first" if order == [2, 1] else "the quick call waits until the slow one is done"


def hang_up(version: str) -> str:
    """After three of eight tests, the app does not need the result any more."""
    c = cluster()
    message = request(1, "tools/call", {"name": "check_gpus"}, {}, token=1)
    with connect(version, c) as send:
        if version == "v0":
            send.write(message)
            until(lambda: c.tested == 3)
            send.write(notification("notifications/cancelled", {"requestId": 1}))
        else:
            host, _, path = send.url.removeprefix("http://").partition("/")
            line = http.client.HTTPConnection(host)
            line.request("POST", "/" + path, json.dumps(message), send.headers(message))
            until(lambda: c.tested == 3)
            line.close()
        with contextlib.suppress(TimeoutError):
            until(lambda: c.tested == GPUS, limit=1.5)
        done = c.tested
    return f"the tool stops after {done} tests" if done < GPUS else f"the tool works on, up to test {done}"


def wrong_job(version: str) -> str:
    """The model wants to stop a job, and it is the wrong one. The user would say no."""
    c, asked = cluster(), []

    def user(question: str) -> bool:
        asked.append(question)
        return False

    with connect(version, c) as send:
        Client(send, user).tool("stop_job", job="big-model")
    if "big-model" in c.running:
        return f"the user reads: {asked[0]} The job goes on"
    return "214 hours of work are gone, nobody was asked"


def second_app(version: str) -> str:
    """One app stops a job, then another app looks at the list."""
    if version == "v0":  # every app starts a server of its own
        with connect(version, cluster()) as one, connect(version, cluster()) as two:
            Client(one).tool("stop_job", job="test-run")
            seen = Client(two).tool("jobs")
    else:
        with connect(version, cluster()) as send:
            Client(send, lambda question: True).tool("stop_job", job="test-run")
            seen = Client(send).tool("jobs")
    return "the other app still sees the job" if "test-run" in seen else "the other app sees that the job is gone"


def late_yes(version: str) -> str:
    """While the user thinks about it, somebody else starts the job again."""
    c, asked = cluster(), []

    def user(question: str) -> bool:
        asked.append(question)
        if len(asked) == 1:
            c.running["big-model"] = Job(run=8, hours=0)
        return len(asked) == 1  # yes to the first question only

    with connect(version, c) as send:
        Client(send, user).tool("stop_job", job="big-model")
    if not asked:
        return "nobody was asked"
    return "the old yes does not count: " + asked[1] if "big-model" in c.running else "run 8 is stopped with the yes for run 7"


def other_copy(version: str, secrets: tuple[bytes, bytes] = (SECRET, SECRET)) -> str:
    """Two copies of the server behind one address. They take turns."""
    if version == "v0":
        return "there is no address, only a pipe"
    c, asked, turn = cluster(), [], [0]
    copies = [build(version, serve_cluster(c, LOGS), secret).app for secret in secrets]

    async def take_turns(scope, receive, send):
        if scope["type"] != "http":
            return await copies[0](scope, receive, send)
        turn[0] += 1
        await copies[turn[0] % 2](scope, receive, send)

    with running(take_turns) as url:
        try:
            Client(Post(url), lambda question: asked.append(question) or True).tool("stop_job", job="test-run")
        except Failed as failed:
            return f"{failed}, the user said yes every time, and the job still runs"
    return f"works, after {len(asked)} question{'' if len(asked) == 1 else 's'}"


def web_page(version: str) -> str:
    """A web page in the browser of the same computer sends a call."""
    if version == "v0":
        return "cannot reach a pipe"
    with connect(version, cluster()) as send:
        send.headers = lambda message, usual=send.headers: {**usual(message), "Origin": "http://bad.example"}
        try:
            return send(request(1, "tools/call", {"name": "jobs"}, {}), None)["result"]["content"][0]["text"]
        except json.JSONDecodeError:
            return "refused (403)"


EVENTS = [overtake, hang_up, wrong_job, second_app, late_yes, other_copy, web_page]


def show(event: Callable, version: str, *more) -> None:
    with contextlib.redirect_stdout(io.StringIO()):  # the tools print too
        what = event(version, *more)
    print(f"  {version}  {what}", flush=True)


if __name__ == "__main__":
    if len(sys.argv) == 3:
        show(globals()[sys.argv[1]], sys.argv[2])
    else:
        for event in EVENTS:
            print(f"\n{event.__name__}: {event.__doc__}")
            for version in ("v0", "v1", "v2", "v3"):
                show(event, version)
        print("\nother_copy, when every copy makes up its own secret:")
        show(other_copy, "v3", (b"one", b"two"))
