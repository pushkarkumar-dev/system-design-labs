"""The server with a stand-in model. A token is one byte here, so any text can be used."""

from __future__ import annotations

import json
import math
import socket
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
import uvicorn

from src import build
from src.server import create_app
from src.stand_in import StandIn

TEXTS = ["Water boils at 100 degrees.", "The train to Zürich is late.", "Bread needs time."]


class Bytes:
    eos_token_id = 0

    def encode(self, text: str) -> list[int]:
        return list(text.encode())

    def decode(self, tokens: list[int], skip_special_tokens: bool = False) -> str:
        return bytes(t for t in tokens if t).decode(errors="replace")


class Gate(StandIn):
    """Stops when it has made the allowed passes. So the test decides what happens in between."""

    def __init__(self) -> None:
        super().__init__([[*text.encode(), 0] for text in TEXTS])
        self.allowed = math.inf
        self.broken = False

    def read(self, rows):
        wait_for(lambda: self.allowed > 0)
        self.allowed -= 1
        if self.broken:
            raise RuntimeError("out of memory")
        return super().read(rows)


def wait_for(condition) -> None:
    end = time.monotonic() + 10
    while not condition():
        assert time.monotonic() < end, "it never happened"
        time.sleep(0.002)


class Service:
    """A real server on a free port, so that a client can really hang up."""

    def __init__(self, version: int) -> None:
        self.model = Gate()
        self.engine = build(version, self.model)
        listener = socket.create_server(("127.0.0.1", 0))
        self.url = f"http://127.0.0.1:{listener.getsockname()[1]}"
        app = create_app(self.engine, Bytes())
        self.server = uvicorn.Server(uvicorn.Config(app, log_level="critical"))
        self.thread = threading.Thread(target=self.server.run, kwargs={"sockets": [listener]})
        self.thread.start()
        wait_for(lambda: self.server.started)
        self.http = httpx.Client(base_url=self.url, timeout=10)

    def close(self) -> None:
        self.model.allowed = math.inf
        self.http.close()
        self.server.should_exit = True
        self.thread.join(10)

    def ask(self, text: str, **more) -> dict:
        body = {"messages": [{"role": "user", "content": text}]} | more
        return self.http.post("/v1/chat/completions", json=body)


@pytest.fixture(params=[0, 1, 2, 3])
def any_version(request):
    service = Service(request.param)
    yield service
    service.close()


@pytest.fixture
def service():
    service = Service(3)
    yield service
    service.close()


def test_answer(any_version):
    answer = any_version.ask("Water boils").json()
    assert answer["object"] == "chat.completion" and answer["model"] == "gpt2"
    [choice] = answer["choices"]
    assert choice["message"] == {"role": "assistant", "content": " at 100 degrees."}
    assert choice["finish_reason"] == "stop"
    assert answer["usage"] == {"prompt_tokens": 11, "completion_tokens": 17, "total_tokens": 28}


def test_max_tokens_counts(service):
    """The old Java client sent maxTokens. The server ignored it and wrote 100 tokens."""
    for field in ("max_tokens", "max_completion_tokens"):
        [choice] = service.ask("Water boils", **{field: 3}).json()["choices"]
        assert choice["message"]["content"] == " at" and choice["finish_reason"] == "length"
    refused = service.ask("Water boils", maxTokens=3)
    assert refused.status_code == 422 and "maxTokens" in refused.text


def stream(service, text: str, **more) -> list:
    body = {"messages": [{"role": "user", "content": text}], "stream": True} | more
    with service.http.stream("POST", "/v1/chat/completions", json=body) as response:
        assert response.headers["content-type"].startswith("text/event-stream")
        return [line.removeprefix("data: ") for line in response.iter_lines() if line]


def test_stream(service):
    *events, last, done = stream(service, "The train to Z")
    pieces = [json.loads(event)["choices"][0]["delta"]["content"] for event in events]
    assert "".join(pieces) == "ürich is late."
    assert pieces[0] == "ü"  # two tokens, one letter: it waits for the second half
    assert json.loads(last)["choices"][0]["finish_reason"] == "stop"
    assert done == "[DONE]"


def test_a_client_can_ask_for_the_count_at_the_end(service):
    """Spring AI 2 asks for it in every stream. Before, the server refused the field with 422."""
    *_, reason, count, done = stream(service, "Water boils", stream_options={"include_usage": True})
    assert json.loads(reason)["choices"][0]["finish_reason"] == "stop"
    assert json.loads(count)["choices"] == []
    assert json.loads(count)["usage"] == {"prompt_tokens": 11, "completion_tokens": 17, "total_tokens": 28}
    assert done == "[DONE]"


def test_people_share_a_pass(service):
    """Three texts, one after the other, need 17 + 23 + 13 passes."""
    service.model.allowed = 0
    with ThreadPoolExecutor(3) as pool:
        first = pool.submit(service.ask, "Water boils")
        wait_for(lambda: service.engine.running)
        rest = [pool.submit(service.ask, text) for text in ("The train", "Brea")]
        wait_for(lambda: inbox(service).qsize() == 2)
        service.model.allowed = math.inf
        answers = [f.result().json()["choices"][0]["message"]["content"] for f in (first, *rest)]
    assert answers == [" at 100 degrees.", " to Zürich is late.", "d needs time."]
    assert service.http.get("/stats").json()["passes"] < 30


def inbox(service):
    [worker] = [t for t in threading.enumerate() if getattr(t, "engine", None) is service.engine]
    return worker.inbox


def test_when_the_reader_hangs_up_the_engine_stops_writing(service):
    service.model.allowed = 2
    body = {"messages": [{"role": "user", "content": "The train"}], "stream": True}
    with service.http.stream("POST", "/v1/chat/completions", json=body) as response:
        next(response.iter_lines())
    #  The connection is closed, and the engine stands in the middle of the third pass.
    wait_for(lambda: inbox(service).qsize() == 1)
    service.model.allowed = math.inf
    stats = service.http.get("/stats").json()
    assert stats["running"] == 0 and stats["blocks_free"] == 64
    assert stats["tokens_written"] == 3  # of 23


def test_bad_requests_are_refused_and_nobody_else_notices(service):
    assert service.ask("").status_code == 400
    assert service.ask("x" * 1000).status_code == 400  # and up to 100 more
    assert service.ask("Water", max_tokens=0).status_code == 400
    assert service.ask("Water", temperature=-1).status_code == 422
    assert service.ask("Water boils").status_code == 200


@pytest.mark.filterwarnings("ignore::pytest.PytestUnhandledThreadExceptionWarning")
def test_a_broken_engine_does_not_look_healthy(service):
    assert service.http.get("/health").json() == {"status": "ok", "model": "gpt2"}
    service.model.broken = True
    assert service.ask("Water boils").status_code == 500
    wait_for(lambda: service.http.get("/health").status_code == 503)
    assert service.ask("Water boils").status_code == 503
