"""The server, with a small model that was never trained: it writes nonsense, but always the same."""

from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict

import pytest
import torch
from fastapi.testclient import TestClient

import texts
import train
from server import create_app
from v2_gpt import GPT, GPTConfig

SIZE = GPTConfig(vocab_size=len(texts.WORDS), context_length=16, n_embd=16, n_head=2, n_layer=2)
ASK = {"prompt": "Tea for Ana. Who gets tea?", "max_tokens": 6, "seed": 1}


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    torch.manual_seed(0)
    model = GPT(SIZE)
    path = tmp_path_factory.mktemp("lab") / "cafe-v2.pt"
    train.save_checkpoint(
        path, model, train.make_optimizer(model), texts.Tokenizer(texts.WORDS, words=True),
        version=2, config=asdict(SIZE), step=0,
    )
    with TestClient(create_app(path)) as client:
        yield client


def test_health(client):
    assert client.get("/health").json() == {
        "status": "ok", "model_loaded": True, "checkpoint": "cafe-v2.pt",
    }


def test_generate_returns_only_the_new_text(client):
    answer = client.post("/generate", json=ASK).json()
    assert "tea for ana. who gets" not in answer["text"]
    assert len(texts.Tokenizer(texts.WORDS, words=True).encode(answer["text"])) == 6
    assert (answer["prompt_tokens"], answer["generated_tokens"]) == (8, 6)


def test_the_same_seed_gives_the_same_text(client):
    def text(**more):
        return client.post("/generate", json={**ASK, "max_tokens": 30, **more}).json()["text"]

    assert text() == text()
    assert text() != text(seed=2)
    assert text(temperature=0) == text(temperature=0, seed=2)


@pytest.mark.parametrize("wrong, status, reason", [
    ({"prompt": "pizza for zoe"}, 400, "does not know: pizza zoe"),
    ({"prompt": "  "}, 400, "the prompt is empty"),
    ({"temperature": -1}, 422, "greater than or equal to 0"),
    ({"top_k": 0}, 422, "greater than or equal to 1"),
    ({"max_tokens": 0}, 422, "greater than or equal to 1"),
    ({"max_tokens": 1_000_000}, 422, "less than or equal to"),
])
def test_a_wrong_request_gets_a_reason_and_no_crash(client, wrong, status, reason):
    answer = client.post("/generate", json={**ASK, **wrong})
    assert answer.status_code == status
    assert reason in answer.text


def test_chat_answers_in_the_format_of_openai(client):
    question = {"role": "user", "content": ASK["prompt"]}
    answer = client.post("/v1/chat/completions", json={
        "model": "any", "messages": [question], "max_tokens": 6, "seed": 1, "stream": False,
    }).json()

    plain = client.post("/generate", json=ASK).json()["text"]
    assert answer["object"] == "chat.completion"
    assert answer["choices"] == [{
        "index": 0,
        "message": {"role": "assistant", "content": plain},  # without the question
        "finish_reason": "length",
    }]
    assert answer["usage"] == {"prompt_tokens": 8, "completion_tokens": 6, "total_tokens": 14}


def test_chat_leaves_a_system_message_out(client):
    def content(messages):
        ask = {"messages": messages, "max_tokens": 6, "seed": 1}
        return client.post("/v1/chat/completions", json=ask).json()["choices"][0]["message"]["content"]

    question = {"role": "user", "content": ASK["prompt"]}
    system = {"role": "system", "content": "You are a helpful assistant."}
    assert content([system, question]) == content([question])


def test_many_requests_at_once_do_not_mix_their_texts(client):
    asks = [{**ASK, "seed": seed, "max_tokens": 12} for seed in range(12)]

    def text(ask):
        return client.post("/generate", json=ask).json()["text"]

    one_by_one = [text(ask) for ask in asks]
    with ThreadPoolExecutor(6) as pool:
        assert list(pool.map(text, asks)) == one_by_one


def test_without_a_model_it_says_what_to_do(tmp_path, monkeypatch):
    monkeypatch.setattr(train, "CHECKPOINTS", tmp_path)
    with TestClient(create_app()) as client:
        assert client.get("/health").json()["status"] == "no_model"
        answer = client.post("/generate", json=ASK)
        assert answer.status_code == 503
        assert "train.py" in answer.text
