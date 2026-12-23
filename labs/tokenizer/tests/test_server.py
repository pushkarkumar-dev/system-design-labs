"""The server, from the outside."""

import pytest
from fastapi.testclient import TestClient

from src import FastBPETokenizer
from src.server import app


@pytest.fixture
def client(v3, tmp_path, monkeypatch):
    path = tmp_path / "tokenizer.json"
    v3.save(str(path))
    monkeypatch.setenv("TOKENIZER_FILE", str(path))
    with TestClient(app) as client:
        yield client


def test_encode_and_decode(client, v3):
    text = "The dog. The dog! 🙂"
    answer = client.post("/encode", json={"text": text}).json()
    assert answer["tokens"] == v3.encode(text)
    assert answer["token_strings"][:4] == ["The", " dog", ".", " The"]
    assert client.post("/decode", json={"tokens": answer["tokens"]}).json() == {"text": text}
    assert client.get("/health").json() == {"status": "ok", "vocab_size": 400}


def test_a_token_that_does_not_exist_is_an_error(client):
    answer = client.post("/decode", json={"tokens": [104, 99_999]})
    assert answer.status_code == 400
    assert "99999" in answer.json()["detail"]


def test_who_loads_the_file_does_not_need_the_server(client, tmp_path):
    path = tmp_path / "copy.json"
    path.write_bytes(client.get("/tokenizer.json").content)
    local = FastBPETokenizer()
    local.load(str(path))
    text = "Is that your dog?"
    assert local.encode(text) == client.post("/encode", json={"text": text}).json()["tokens"]


def test_no_file_no_server(tmp_path, monkeypatch):
    """It used to train another tokenizer and answer with other numbers."""
    monkeypatch.setenv("TOKENIZER_FILE", str(tmp_path / "missing.json"))
    with pytest.raises(RuntimeError, match="src.train"):
        with TestClient(app):
            pass
