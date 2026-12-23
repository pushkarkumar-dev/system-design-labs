"""The server, asked as a program would ask it."""

import threading
import time

import pytest
from fastapi.testclient import TestClient

from src import OffloadingExecutor, server

from .conftest import workflow


@pytest.fixture
def client():
    with TestClient(server.app) as client:
        yield client


def finished(client, prompt_id: str) -> dict:
    """Asks until the workflow is done, as every client does."""
    for _ in range(500):
        answer = client.get(f"/history/{prompt_id}").json()
        if answer:
            return answer[prompt_id]
        time.sleep(0.01)
    raise TimeoutError(prompt_id)


def submit(client, flow: dict) -> str:
    return client.post("/prompt", json={"prompt": flow}).json()["prompt_id"]


def test_from_the_workflow_to_the_picture(client):
    done = finished(client, submit(client, workflow()))
    assert done["status"]["status_str"] == "success"
    assert done["status"]["completed"] is True
    image = done["outputs"]["9"]["images"][0]
    assert image["type"] == "output"
    file = client.get("/view", params=image)
    assert file.headers["content-type"] == "image/png"
    assert file.content.startswith(b"\x89PNG")


def test_the_history_says_what_came_from_the_cache(client):
    first = finished(client, submit(client, workflow()))
    second = finished(client, submit(client, workflow(seed=6)))
    assert first["status"]["messages"] == [["execution_cached", {"nodes": []}]]
    assert second["status"]["messages"] == [["execution_cached", {"nodes": ["4", "5", "6", "7"]}]]


def test_a_broken_workflow_is_refused_at_once(client):
    flow = workflow()
    del flow["3"]["inputs"]["model"]
    answer = client.post("/prompt", json={"prompt": flow})
    assert answer.status_code == 400
    assert answer.json()["error"]["message"] == "node 3 (KSampler): missing a required argument: 'model'"


def test_a_workflow_that_fails_does_not_stop_the_worker(client):
    bad = finished(client, submit(client, workflow(batch_size=2)))
    assert bad["status"]["status_str"] == "error"
    assert "one picture at a time" in bad["status"]["messages"][0][1]["exception_message"]
    assert finished(client, submit(client, workflow()))["status"]["completed"] is True


def test_what_nobody_knows(client):
    assert client.get("/history/unknown").json() == {}
    assert client.get("/view", params={"filename": "unknown.png"}).status_code == 404


def test_one_workflow_at_a_time(client):
    """Eight requests at once. With a thread for each of them, all would be inside together."""
    inside, most, go_on = [], [], threading.Event()

    class Slow(OffloadingExecutor):
        def run(self, flow):
            inside.append(1)
            most.append(len(inside))
            go_on.wait(10)
            inside.pop()
            return super().run(flow)

    client.app.state.worker.executor = Slow()
    ids = [submit(client, workflow(seed=seed)) for seed in range(8)]
    assert client.get("/prompt").json() == {"exec_info": {"queue_remaining": 8}}
    go_on.set()
    for prompt_id in ids:
        assert finished(client, prompt_id)["status"]["completed"] is True
    assert max(most) == 1


def test_old_workflows_are_forgotten(client, monkeypatch):
    monkeypatch.setattr(server, "HISTORY_SIZE", 3)
    ids = [submit(client, workflow(seed=seed)) for seed in range(5)]
    finished(client, ids[-1])
    assert [bool(client.get(f"/history/{i}").json()) for i in ids] == [False, False, True, True, True]
