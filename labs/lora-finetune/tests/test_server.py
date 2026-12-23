"""The HTTP server with the toy."""

import pytest
from fastapi.testclient import TestClient

from src import toy
from src.server import app


def samples(answers):
    return [{"prompt": question, "answer": answer} for question, answer in zip(toy.QUESTIONS, answers)]


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("LORA_ADAPTERS", str(tmp_path))
    monkeypatch.setenv("LORA_BASE_MODEL", "toy")
    with TestClient(app) as client:
        yield client


def ask(client, customer):
    answer = client.post("/generate", json={"customer": customer, "prompt": toy.QUESTIONS[0]})
    assert answer.status_code == 200, answer.text
    return answer.json()["text"]


def test_two_customers_and_the_plain_model(client):
    for customer, answers in {"harbour": toy.HARBOUR, "manor": toy.MANOR}.items():
        trained = client.post("/train", json={"customer": customer, "samples": samples(answers)}).json()
        assert trained["trained_numbers"] == 512
        assert trained["frozen_numbers"] == 4096
        assert trained["last_loss"] < trained["first_loss"]
    assert ask(client, "harbour") == toy.HARBOUR[0]
    assert ask(client, "manor") == toy.MANOR[0]
    assert ask(client, "plain") == toy.PLAIN[0]
    assert client.get("/stats").json()["customers"] == ["harbour", "manor", "plain"]


def test_customers_are_still_there_after_a_restart(client):
    client.post("/train", json={"customer": "harbour", "samples": samples(toy.HARBOUR)})
    with TestClient(app) as restarted:
        assert ask(restarted, "harbour") == toy.HARBOUR[0]


def test_mistakes_get_an_answer_that_says_what_is_wrong(client):
    question = {"prompt": toy.QUESTIONS[0]}
    assert client.post("/generate", json={"customer": "nobody", **question}).status_code == 404
    assert client.post("/generate", json={"prompt": "what about bananas?"}).status_code == 422
    assert client.post("/generate", json={**question, "max_words": 100}).status_code == 422
    assert client.post("/train", json={"customer": "../x", "samples": samples(toy.HARBOUR)}).status_code == 422
    assert client.post("/train", json={"customer": "plain", "samples": samples(toy.HARBOUR)}).status_code == 409
    assert ask(client, "plain") == toy.PLAIN[0]
