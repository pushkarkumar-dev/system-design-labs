import pytest
from fastapi.testclient import TestClient

from src.models import WORDS
from src.server import app

client = TestClient(app)


@pytest.mark.parametrize("version", ["v0", "v1", "v2", "v3"])
def test_generate(version):
    answer = client.post("/generate", json={"prompt": "the cat", "version": version, "seed": 3}).json()
    assert answer["tokens"] == len(answer["text"].split())
    assert set(answer["text"].split()) <= set(WORDS)
    if version == "v0":
        assert answer["target_calls"] == answer["tokens"]
        assert answer["speedup"] == pytest.approx(1.0)
    else:
        assert answer["target_calls"] <= answer["tokens"]
        assert 0 <= answer["kept"] <= answer["guessed"]


def test_at_temperature_0_every_version_writes_the_same_text():
    texts = {
        client.post("/generate", json={"version": version, "temperature": 0, "max_tokens": 30}).json()["text"]
        for version in ("v0", "v1", "v2", "v3")
    }
    assert len(texts) == 1


@pytest.mark.parametrize("prompt", ["", "the zebra"])
def test_a_prompt_that_the_models_cannot_read_is_a_422(prompt):
    assert client.post("/generate", json={"prompt": prompt}).status_code == 422


def test_stats_adds_the_requests_up():
    before = client.get("/stats").json()
    runs = [client.post("/generate", json={"version": "v1", "seed": seed}).json() for seed in (1, 2)]
    after = client.get("/stats").json()
    assert after["requests"] - before["requests"] == 2
    for name in ("tokens", "target_calls", "draft_calls", "guessed", "kept"):
        assert after[name] - before[name] == sum(run[name] for run in runs)


def test_health():
    assert client.get("/health").json()["status"] == "ok"
