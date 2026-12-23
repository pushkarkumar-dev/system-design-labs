import pytest
from fastapi.testclient import TestClient

from src.server import app

client = TestClient(app)


def test_a_prompt_from_the_optimizer_answers_a_ticket():
    result = client.post("/optimize", json={"version": "v3", "trials": 30}).json()
    assert len(result["prompt"]["demos"]) == 5
    assert result["trials"] == 30
    assert result["calls"] == 30 * 40 + 100

    ticket = "When do I get the refund for my lamp?"
    without = client.post("/answer", json={"ticket": ticket}).json()
    with_prompt = client.post("/answer", json={"ticket": ticket, "prompt": result["prompt"]}).json()
    assert without == {"team": "billing"}
    assert with_prompt == {"team": "returns"}


def test_the_limit_is_reported():
    v3 = client.post("/optimize", json={"version": "v3", "calls": 250}).json()
    assert v3["trials"] == 3
    v2 = client.post("/optimize", json={"version": "v2", "calls": 30})
    assert v2.status_code == 422
    assert "no calls left" in v2.json()["detail"]


@pytest.mark.parametrize("body", [{"version": "v9"}, {"trials": 0}])
def test_a_bad_request(body):
    assert client.post("/optimize", json=body).status_code == 422


def test_health():
    assert client.get("/health").json() == {"status": "ok"}
