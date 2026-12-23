"""The page of this lab runs the server in the browser. These tests send the same messages through the real servers.

page_cases.json is written by `node tools/labs_check.mjs mcp-server --write` in the root of the repo.
"""

from __future__ import annotations

import asyncio
import contextlib
import io
import json
import sys
from pathlib import Path

import pytest

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src import v2_advanced, v3_ask  # noqa: E402
from src.cluster import GPUS, Cluster, Job, serve_cluster  # noqa: E402
from src.protocol import request  # noqa: E402
from src.server import Call  # noqa: E402

PAGE = json.loads((LAB / "tests" / "page_cases.json").read_text())


async def send(server, version: int, secret: str, message: dict):
    """One message to one version. Returns the answer and the progress messages on the way."""
    if version < 2:
        return await server.handle(message, Call()), []
    http = v3_ask.Http(server, secret.encode()) if version == 3 else v2_advanced.Http(server)
    call = http.call_for(message)
    answer = None
    with contextlib.suppress(asyncio.CancelledError):
        answer = await http.handle(message, call)
    news = []
    while not call.events.empty():
        news.append(call.events.get_nowait())
    return answer, news


@pytest.mark.parametrize("case", PAGE["runs"])
def test_the_server_says_what_the_page_says(case):
    stop_after = len(case["news"]) if case["answer"] is None else GPUS

    async def test(gpu: int) -> None:
        if gpu > stop_after:  # the app has hung up
            raise asyncio.CancelledError

    cluster = Cluster(test)
    cluster.running = {name: Job(run=run, hours=hours) for name, run, hours in case["before"]}
    server = serve_cluster(cluster, LAB / "examples" / "logs")
    printed = io.StringIO()
    with contextlib.redirect_stdout(printed):
        answer, news = asyncio.run(send(server, case["version"], case["secret"], case["message"]))

    assert answer == case["answer"]
    assert news == case["news"]
    assert [[name, job.run, job.hours] for name, job in cluster.running.items()] == case["after"]
    if case["answer"] is not None:  # a stopped test has printed one line more than it has tested
        assert printed.getvalue().splitlines() == case["printed"]


def changed(mission: int) -> str:
    """The file of a mission with its one line changed, as the visitor finds it."""
    told = PAGE["missions"][mission]
    lines = (LAB / told["file"]).read_text().splitlines(keepends=True)
    at = next(i for i, line in enumerate(lines) if told["line"] in line)
    indent = lines[at][: len(lines[at]) - len(lines[at].lstrip())]
    lines[at] = f"{indent}{told['put']}\n" if told["put"] else ""
    return "".join(lines)


@pytest.mark.parametrize("source, spoiled", [("lab", False), ("mission", True)])
def test_without_that_line_a_print_lands_in_the_pipe(source, spoiled, monkeypatch):
    module = {"__name__": "v0"}
    text = changed(0) if source == "mission" else (LAB / PAGE["missions"][0]["file"]).read_text()
    exec(compile(text, "v0_stdio.py", "exec"), module)

    async def at_once(gpu: int) -> None:
        pass

    line = json.dumps(request(1, "tools/call", {"name": "check_gpus", "arguments": {}}, {}))
    pipe = io.StringIO()
    monkeypatch.setattr(sys, "stdin", io.StringIO(line + "\n"))
    monkeypatch.setattr(sys, "stdout", pipe)
    module["main"](serve_cluster(Cluster(at_once), LAB))

    assert pipe.getvalue().startswith("testing GPU 1") is spoiled


def test_with_secrets_of_their_own_the_copies_ask_again():
    assert "secret = secrets.token_hex(32)" in changed(1)
    assert 'os.environ.get("MCP_SECRET")' not in changed(1)

    async def at_once(gpu: int) -> None:
        pass

    server = serve_cluster(Cluster(at_once), LAB)
    can = {"elicitation": {"form": {}}}
    call = {"name": "stop_job", "arguments": {"job": "big-model"}}
    asked, _ = asyncio.run(send(server, 3, "one", request(1, "tools/call", call, can)))
    yes = {"sure": {"action": "accept", "content": {}}}
    again = {**call, "inputResponses": yes, "requestState": asked["result"]["requestState"]}
    other, _ = asyncio.run(send(server, 3, "two", request(2, "tools/call", again, can)))

    assert other["result"]["resultType"] == "input_required"
