"""The promises of the four versions, and the limits they still have.

The servers are real: v0 behind two pipes, v1 to v3 behind a port of this computer. The slow
tool waits for the tests and not for the clock.
"""

from __future__ import annotations

import asyncio
import io
import json
import subprocess
import sys
import threading
from pathlib import Path
from urllib.request import Request, urlopen

import pytest

LAB = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(LAB), str(LAB / "examples")]

import break_it
from break_it import LOGS, SECRET, build, connect, running, until
from src import v0_stdio
from src.client import ROUNDS, Client, Failed, Pipe, Post
from src.cluster import GPUS, Cluster, Job, serve_cluster
from src.protocol import MCP, VERSION, Refused, notification, parse, request
from src.server import Call, Server, Tool

ALL = ["v0", "v1", "v2", "v3"]
HTTP = ["v1", "v2", "v3"]


async def at_once(gpu: int) -> None:
    pass


@pytest.fixture
def cluster() -> Cluster:
    return Cluster(at_once)


@pytest.fixture
def server(cluster) -> Server:
    return serve_cluster(cluster, LOGS)


def ask(server: Server, method: str, **params) -> dict:
    """One message to the core of the server, without any way in between."""
    return asyncio.run(server.handle(request(1, method, params, {}), Call()))


def yes(question: str) -> bool:
    return True


def no(question: str) -> bool:
    return False


# ---- the messages ----


@pytest.mark.parametrize(
    "text, code",
    [
        ("this is not JSON", -32700),
        ("[1, 2]", -32600),
        ('{"id": 1}', -32600),
        ('{"id": null, "method": "tools/list"}', -32600),
        ('{"id": true, "method": "tools/list"}', -32600),
        ('{"id": 1, "method": "tools/list", "params": []}', -32602),
    ],
)
def test_what_is_not_a_message_is_refused(text, code):
    with pytest.raises(Refused) as refused:
        parse(text)
    assert refused.value.error["code"] == code


def test_a_client_of_last_year_learns_which_version_we_speak(server):
    old = {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-11-25"}}
    error = asyncio.run(server.handle(old, Call()))["error"]
    assert error["code"] == -32602
    assert VERSION in error["message"]


def test_another_version_gets_the_list_of_ours(server):
    message = request(7, "tools/list", {}, {})
    message["params"]["_meta"][MCP + "protocolVersion"] = "1900-01-01"
    answer = asyncio.run(server.handle(message, Call()))
    assert answer["id"] == 7
    assert answer["error"]["code"] == -32022
    assert answer["error"]["data"] == {"supported": ["2026-07-28"], "requested": "1900-01-01"}


def test_a_notification_gets_no_answer(server):
    assert asyncio.run(server.handle(parse('{"method": "notifications/cancelled"}'), Call())) is None


@pytest.mark.parametrize(
    "method, params, code",
    [
        ("tools/run", {}, -32601),
        ("tools/call", {"name": "delete_all"}, -32602),
        ("resources/read", {"uri": "cluster://secrets"}, -32602),
        ("prompts/get", {"name": "why_did_it_fail"}, -32602),
    ],
)
def test_what_does_not_exist_is_an_error_of_the_protocol(server, method, params, code):
    assert ask(server, method, **params)["error"]["code"] == code


# ---- what every version answers ----


@pytest.mark.parametrize("version", ALL)
def test_every_version_gives_the_same_answers(version, cluster):
    with connect(version, cluster) as send:
        client = Client(send, yes)
        found = client.call("server/discover")
        assert found["supportedVersions"] == [VERSION]
        assert found["resultType"] == "complete"
        assert [tool["name"] for tool in client.call("tools/list")["tools"]] == ["jobs", "check_gpus", "stop_job", "read_log"]
        assert client.tool("jobs") == "big-model: run 7, 214 hours\ntest-run: run 31, 2 hours"
        assert client.tool("check_gpus") == "all 8 GPUs work"
        assert client.tool("stop_job", job="test-run") == "test-run is stopped"
        assert client.tool("jobs") == "big-model: run 7, 214 hours"
        assert "Stop only your own jobs" in client.call("resources/read", uri="cluster://rules")["contents"][0]["text"]
        prompt = client.call("prompts/get", name="why_did_it_fail", arguments={"job": "big-model"})
        assert prompt["messages"][0]["content"]["text"].startswith("The job big-model has failed")


def test_a_tool_describes_itself(server):
    tools = {tool["name"]: tool for tool in ask(server, "tools/list")["result"]["tools"]}
    assert tools["stop_job"] == {
        "name": "stop_job",
        "description": "Stops a job. What it has computed is lost.",
        "inputSchema": {"type": "object", "properties": {"job": {"type": "string"}}, "required": ["job"]},
    }


@pytest.mark.parametrize(
    "arguments, message",
    [
        ({}, "the argument 'job' is missing"),
        ({"job": 3}, "the argument 'job' has to be of type string, not 3"),
        ({"job": "test-run", "force": True}, "no argument 'force', there are: job"),
        ({"job": "test"}, "no job 'test', there are: big-model, test-run"),
    ],
)
def test_the_model_can_read_what_was_wrong_with_its_call(server, arguments, message):
    result = ask(server, "tools/call", name="stop_job", arguments=arguments)["result"]
    assert result["isError"] is True
    assert result["content"][0]["text"] == message


def test_true_is_not_a_number():
    """For Python, True is an int. For JSON it is not."""

    async def wait(call, minutes):
        return "done"

    server = Server([Tool(wait, {"type": "object", "properties": {"minutes": {"type": "integer"}}})])
    assert ask(server, "tools/call", name="wait", arguments={"minutes": True})["result"]["isError"] is True
    assert ask(server, "tools/call", name="wait", arguments={"minutes": 5})["result"]["isError"] is False


def test_our_own_mistakes_do_not_show_our_code(server, capsys):
    server.methods["tools/list"] = lambda params, call: 1 / 0
    error = ask(server, "tools/list")["error"]
    assert error == {"code": -32603, "message": "something went wrong in the server"}
    assert "ZeroDivisionError" in capsys.readouterr().err


# ---- the folder ----


@pytest.fixture
def two_folders(tmp_path) -> Path:
    (tmp_path / "logs").mkdir()
    (tmp_path / "logs" / "a.log").write_text("fine")
    (tmp_path / "logs-old").mkdir()
    (tmp_path / "logs-old" / "a.log").write_text("not for you")
    (tmp_path / "logs" / "link").symlink_to(tmp_path / "logs-old")
    return tmp_path


@pytest.mark.parametrize("path", ["../logs-old/a.log", "link/a.log", "/etc/hosts", "{here}/logs-old/a.log"])
def test_a_tool_cannot_read_outside_of_its_folder(cluster, two_folders, path):
    server = serve_cluster(cluster, two_folders / "logs")
    path = path.format(here=two_folders)
    result = ask(server, "tools/call", name="read_log", arguments={"file": path})["result"]
    assert result == {**result, "isError": True, "content": [{"type": "text", "text": f"{path} is outside the folder of this server"}]}


@pytest.mark.parametrize("path", ["a.log", "./b/../a.log", "{here}/logs/a.log"])
def test_a_tool_can_read_inside_of_its_folder(cluster, two_folders, path):
    server = serve_cluster(cluster, two_folders / "logs")
    result = ask(server, "tools/call", name="read_log", arguments={"file": path.format(here=two_folders)})["result"]
    assert result["content"][0]["text"] == "fine"


def test_a_path_that_the_schema_does_not_call_a_path_is_not_checked(two_folders):
    """The limit of this check, written down: every new tool needs the mark."""

    async def show(call, target):
        return Path(target).read_text()

    server = Server([Tool(show, {"type": "object", "properties": {"target": {"type": "string"}}})], folder=two_folders / "logs")
    arguments = {"target": str(two_folders / "logs-old" / "a.log")}
    assert ask(server, "tools/call", name="show", arguments=arguments)["result"]["content"][0]["text"] == "not for you"


# ---- v0: the pipe ----


def test_v0_one_message_is_one_line(server):
    out = io.StringIO()
    lines = [json.dumps(request(n, "tools/call", {"name": "jobs"}, {})) + "\n" for n in (1, 2)]
    v0_stdio.serve(server, [lines[0], "oops\n", '{"method": "notifications/cancelled"}\n', lines[1]], out)
    first, wrong, second = out.getvalue().splitlines()
    assert json.loads(first)["result"]["content"][0]["text"].count("\n") == 1, "a real line break in the text"
    assert json.loads(wrong) == {"jsonrpc": "2.0", "error": {"code": -32700, "message": "this is not JSON"}}
    assert json.loads(second)["id"] == 2


def test_v0_a_print_in_a_tool_does_not_get_into_the_pipe():
    """With the real program, because this is about its stdout."""
    command = [sys.executable, "-m", "src.example_server", "--pace", "0"]
    pipe = Pipe(command, cwd=LAB, stderr=subprocess.PIPE)
    assert Client(pipe).tool("check_gpus") == "all 8 GPUs work"
    log = pipe.child.stderr
    pipe.close()  # the server ends by itself when its input is closed
    assert log.read().count("testing GPU") == GPUS
    log.close()


# ---- v0 to v1: one after the other, or all at once ----


@pytest.mark.parametrize(
    "version, what",
    [("v0", "the quick call waits until the slow one is done")] + [(v, "the quick answer comes first") for v in HTTP],
)
def test_a_quick_call_behind_a_slow_one(version, what):
    assert break_it.overtake(version) == what


def test_v0_every_app_has_a_server_of_its_own_and_from_v1_on_they_share_one():
    assert break_it.second_app("v0") == "the other app still sees the job"
    assert break_it.second_app("v1") == "the other app sees that the job is gone"


# ---- v1: the address ----


@pytest.fixture(params=HTTP)
def http(request, server):
    """v1, v2 and v3 behind a port, open to one web page, with a token."""
    app = build(request.param, server, token="made-up-token", origins=["http://good.example"]).app
    with running(app) as url:
        yield Post(url, token="made-up-token")


def status(http: Post, message: dict | None, method: str = "POST", **headers) -> int:
    """The HTTP status for this message, with some headers changed. None takes one away."""
    usual = http.headers(message) if message and "id" in message else {"Authorization": f"Bearer {http.token}"}
    changed = {**usual, **{name.replace("_", "-"): value for name, value in headers.items()}}
    kept = {name: value for name, value in changed.items() if value is not None}
    body = None if message is None else json.dumps(message).encode()
    try:
        with urlopen(Request(http.url, body, kept, method=method), timeout=10) as reply:
            return reply.status
    except OSError as error:
        return error.code


def test_the_door_checks_the_token_and_the_web_page(http):
    message = request(1, "tools/list", {}, {})
    assert status(http, message) == 200
    assert status(http, message, Authorization=None) == 401
    assert status(http, message, Authorization="Bearer wrong") == 401
    assert status(http, message, Origin="http://good.example") == 200
    assert status(http, message, Origin="http://bad.example") == 403


def test_one_address_that_only_takes_posts(http):
    assert status(http, None, "GET") == 405
    assert status(http, None, "DELETE") == 405
    assert status(http, notification("notifications/something", {})) == 202
    assert status(http, request(1, "tools/run", {}, {})) == 404
    assert status(http, request(1, "tools/call", {"name": "delete_all"}, {})) == 400


def test_the_headers_have_to_say_the_same_as_the_message(http):
    """A gateway reads the headers and lets the call pass. We run what stands in the message."""
    message = request(1, "tools/call", {"name": "jobs"}, {})
    assert status(http, message) == 200
    assert status(http, message, Mcp_Name="check_gpus") == 400
    assert status(http, message, Mcp_Name=None) == 400
    assert status(http, message, Mcp_Method="tools/list") == 400
    assert status(http, message, MCP_Protocol_Version="2025-11-25") == 400


def test_a_refused_message_gets_its_number_back(http):
    message = request(5, "tools/call", {"name": "jobs"}, {})
    http.headers = lambda _, usual=http.headers(message): {**usual, "Mcp-Name": "other"}
    answer = http(message, None)
    assert (answer["id"], answer["error"]["code"]) == (5, -32020)


def test_a_name_with_other_letters_travels_as_base64(http):
    with pytest.raises(Failed, match="no tool 'prüfen'"):
        Client(http).tool("prüfen")


# ---- v1 to v2: the answer is a stream ----


def test_v2_says_how_far_it_is(cluster):
    heard = []
    with connect("v2", cluster) as send:
        assert Client(send, hear=heard.append).tool("check_gpus") == "all 8 GPUs work"
    assert [(news["progress"], news["total"]) for news in heard] == [(n, 8) for n in range(1, 9)]
    assert {news["progressToken"] for news in heard} == {1}


def test_v1_is_silent(cluster):
    heard = []
    with connect("v1", cluster) as send:
        assert Client(send, hear=heard.append).tool("check_gpus") == "all 8 GPUs work"
    assert heard == []


def test_v2_only_makes_a_stream_when_there_is_something_to_say(cluster):
    def kind(method, params, token):
        message = request(1, method, params, {}, token)
        with urlopen(Request(send.url, json.dumps(message).encode(), send.headers(message))) as reply:
            return reply.headers.get_content_type()

    with connect("v2", cluster) as send:
        assert kind("tools/call", {"name": "check_gpus"}, 1) == "text/event-stream"
        assert kind("tools/call", {"name": "check_gpus"}, None) == "application/json", "nobody wants to hear it"
        assert kind("tools/call", {"name": "jobs"}, 1) == "application/json"


@pytest.mark.parametrize("version", ["v0", "v1"])
def test_before_v2_a_tool_works_on_when_the_app_has_hung_up(version):
    assert break_it.hang_up(version) == "the tool works on, up to test 8"


@pytest.mark.parametrize("version", ["v2", "v3"])
def test_from_v2_on_a_tool_stops_when_the_app_hangs_up(version):
    stopped, go = threading.Event(), threading.Event()

    async def test(gpu):
        try:
            while gpu > 1 and not go.is_set():
                await asyncio.sleep(0.005)
        except asyncio.CancelledError:
            stopped.set()
            raise

    class HangUp(Exception):
        pass

    def hear(news):
        raise HangUp

    cluster = Cluster(test)
    with connect(version, cluster) as send:
        with pytest.raises(HangUp):
            Client(send, hear=hear).tool("check_gpus")
        assert stopped.wait(timeout=10)
        go.set()
    assert cluster.tested == 1


# ---- v2 to v3: a question ----


@pytest.mark.parametrize("version", ["v0", "v1", "v2"])
def test_before_v3_nobody_is_asked(version, cluster):
    asked = []
    with connect(version, cluster) as send:
        Client(send, asked.append).tool("stop_job", job="big-model")
    assert "big-model" not in cluster.running
    assert asked == []


def test_v3_stops_a_job_only_after_a_yes(cluster):
    asked = []
    with connect("v3", cluster) as send:
        said = Client(send, lambda question: asked.append(question)).tool("stop_job", job="big-model")
        assert said == "big-model goes on, the user said no"
        assert asked == ["Stop big-model, run 7? 214 hours of work are lost."]
        assert "big-model" in cluster.running
        assert Client(send, yes).tool("stop_job", job="big-model") == "big-model is stopped"
        assert "big-model" not in cluster.running


def test_v3_the_question_is_an_answer_and_the_tool_runs_twice(server):
    """No message goes from the server to the app by itself."""
    started = []

    async def pay(call):
        started.append("from the first line")
        return "paid" if await call.ask("Pay 5?") else "not paid"

    server.tools["pay"] = Tool(pay, {"type": "object"})
    with running(build("v3", server).app) as url:
        client = Client(Post(url), yes)
        assert client.tool("pay") == "paid"
    assert client.number == 2, "two messages from the app"
    assert started == ["from the first line"] * 2


def first_answer(send, name: str, **arguments) -> dict:
    message = request(1, "tools/call", {"name": name, "arguments": arguments}, {"elicitation": {}})
    return send(message, None)["result"]


def second_try(send, state: str, said: dict, name: str, **arguments) -> dict:
    params = {"name": name, "arguments": arguments, "inputResponses": {"sure": said}, "requestState": state}
    return send(request(2, "tools/call", params, {"elicitation": {}}), None)["result"]


YES = {"action": "accept", "content": {}}


def test_v3_the_server_remembers_nothing_while_the_user_thinks(cluster):
    """Between the question and the yes, the server is started again."""
    with connect("v3", cluster) as send:
        state = first_answer(send, "stop_job", job="test-run")["requestState"]
    with connect("v3", cluster) as send:
        assert second_try(send, state, YES, "stop_job", job="test-run")["resultType"] == "complete"
    assert "test-run" not in cluster.running


def test_v3_a_yes_counts_for_one_question_about_one_call(cluster):
    with connect("v3", cluster) as send:
        state = first_answer(send, "stop_job", job="test-run")["requestState"]
        other_job = second_try(send, state, YES, "stop_job", job="big-model")
        assert other_job["resultType"] == "input_required"
        assert "big-model, run 7" in other_job["inputRequests"]["sure"]["params"]["message"]
        made_up = second_try(send, "0" * 64, YES, "stop_job", job="test-run")
        assert made_up["resultType"] == "input_required"
        cluster.running["test-run"] = Job(run=32, hours=0)
        too_late = second_try(send, state, YES, "stop_job", job="test-run")
        assert "test-run, run 32" in too_late["inputRequests"]["sure"]["params"]["message"]
    assert set(cluster.running) == {"big-model", "test-run"}


@pytest.mark.parametrize("said", [{"action": "decline"}, {"action": "cancel"}, {"action": "yes"}])
def test_v3_everything_but_accept_is_a_no(cluster, said):
    with connect("v3", cluster) as send:
        state = first_answer(send, "stop_job", job="test-run")["requestState"]
        second_try(send, state, said, "stop_job", job="test-run")
    assert "test-run" in cluster.running


def test_v3_copies_with_the_same_secret_accept_each_others_seals():
    assert break_it.other_copy("v3", (SECRET, SECRET)) == "works, after 1 question"


def test_v3_copies_with_their_own_secrets_ask_for_ever():
    assert break_it.other_copy("v3", (b"one", b"two")).startswith(f"the server has asked {ROUNDS} times")


@pytest.mark.parametrize("can", [{}, {"elicitation": {"url": {}}}])
def test_v3_an_app_that_cannot_ask_gets_an_error_and_the_job_goes_on(cluster, can):
    message = request(1, "tools/call", {"name": "stop_job", "arguments": {"job": "big-model"}}, can)
    with connect("v3", cluster) as send:
        assert send(message, None)["error"]["code"] == -32021
        assert status(send, message) == 400
    assert "big-model" in cluster.running


def test_v3_a_tool_that_catches_all_its_errors_does_not_catch_the_question(server):
    async def careful(call):
        try:
            return "yes" if await call.ask("Sure?") else "no"
        except Exception:
            return "something went wrong, I just go on"

    server.tools["careful"] = Tool(careful, {"type": "object"})
    with running(build("v3", server).app) as url:
        assert Client(Post(url), no).tool("careful") == "no"


def test_v3_can_ask_in_the_middle_of_a_stream(server):
    async def two_steps(call):
        await call.progress(1, 2)
        return "yes" if await call.ask("Go on?") else "no"

    server.tools["two_steps"] = Tool(two_steps, {"type": "object"})
    with running(build("v3", server).app) as url:
        assert Client(Post(url), yes, hear=lambda news: None).tool("two_steps") == "yes"


def test_a_web_page_cannot_call_the_server_of_this_computer():
    assert [break_it.web_page(version) for version in HTTP] == ["refused (403)"] * 3
