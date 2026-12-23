"""The HTTP server."""

import time

import pytest
from fastapi.testclient import TestClient

from src.server import app
from src.world import share_of_yours, your_pictures
import torch


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("SD_ADAPTERS", str(tmp_path))
    with TestClient(app) as client:
        yield client


def wait(client, job_id):
    for _ in range(600):
        job = client.get(f"/status/{job_id}").json()
        if job["status"] in ("done", "failed"):
            return job
        time.sleep(0.05)
    raise AssertionError(f"still {job['status']}")


def yours(client, adapter, caption):
    answer = client.post("/draw", json={"adapter": adapter, "caption": caption, "count": 200})
    assert answer.status_code == 200, answer.text
    return share_of_yours(torch.tensor(answer.json()["pictures"]))


def test_teach_it_a_dog(client):
    assert yours(client, None, "a sks dog") < 0.05
    answer = client.post("/train", json={"pictures": your_pictures().tolist()})
    assert answer.status_code == 202
    job = wait(client, answer.json()["job_id"])
    assert (job["status"], job["step"], job["error"]) == ("done", 400, None)
    assert job["trained_numbers"] == 1024
    assert yours(client, job["job_id"], "a sks dog") > 0.8
    assert yours(client, job["job_id"], "a dog") < 0.1

    [adapter] = client.get("/adapters").json()
    assert adapter["job_id"] == job["job_id"]
    with TestClient(app) as restarted:
        assert yours(restarted, job["job_id"], "a sks dog") > 0.8


def test_jobs_wait_in_line(client):
    pictures = your_pictures().tolist()
    ids = [client.post("/train", json={"pictures": pictures, "steps": 30}).json()["job_id"] for _ in range(3)]
    assert [wait(client, job_id)["status"] for job_id in ids] == ["done"] * 3


def test_a_job_that_fails_says_why(client, monkeypatch):
    def broken(*_, **__):
        raise RuntimeError("out of memory")

    monkeypatch.setattr("src.v3_lora.teach", broken)
    job = wait(client, client.post("/train", json={"pictures": [[0, 0]]}).json()["job_id"])
    assert (job["status"], job["error"]) == ("failed", "out of memory")


def test_mistakes(client):
    assert client.get("/status/nobody").status_code == 404
    assert client.post("/draw", json={"adapter": "nobody"}).status_code == 404
    assert client.post("/draw", json={"caption": "a horse"}).status_code == 422
    assert client.post("/train", json={"pictures": []}).status_code == 422
    assert client.post("/train", json={"pictures": [[1, 2, 3]]}).status_code == 422
