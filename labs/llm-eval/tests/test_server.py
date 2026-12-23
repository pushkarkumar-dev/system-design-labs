import pytest
from fastapi.testclient import TestClient

from src.server import app

client = TestClient(app)


def test_evaluate_two_toy_models():
    v1 = client.post("/evaluate", json={"version": "v1", "questions": 500}).json()
    assert v1["gap_low"] is None
    v3 = client.post("/evaluate", json={"version": "v3", "questions": 500}).json()
    assert v3["removed"] == 100  # b has read 20% of them before
    assert v3["a"]["questions"] == 400
    assert v3["gap_low"] < v3["gap"] < v3["gap_high"]


def test_compare_your_own_results():
    before = [True] * 60 + [False] * 40
    after = [True] * 85 + [False] * 15
    answer = client.post("/compare", json={"a": before, "b": after}).json()
    assert answer["verdict"] == "b is better"
    assert answer["gap"] == pytest.approx(0.25)
    assert answer["luck"] == pytest.approx(1 / 2001)


def test_interval():
    assert client.get("/interval?right=0&count=10").json() == pytest.approx({"low": 0, "high": 0.278}, abs=0.001)


@pytest.mark.parametrize("path", ["/interval?right=11&count=10", "/interval?right=-1&count=10"])
def test_impossible_scores(path):
    assert client.get(path).status_code == 422


@pytest.mark.parametrize("body", [{"a": [], "b": []}, {"a": [True], "b": [True, False]}])
def test_results_must_be_for_the_same_questions(body):
    assert client.post("/compare", json=body).status_code == 422


def test_health():
    assert client.get("/health").json() == {"status": "ok"}
