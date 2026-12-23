import pytest
from fastapi.testclient import TestClient

from src.server import app

client = TestClient(app)


def test_quantize_your_own_weights():
    answer = client.post("/quantize", json={"weights": [1.0, 0.01], "version": "v0"}).json()
    assert answer["restored"] == pytest.approx([1.0, 0.0079], abs=0.0001)
    assert answer["bytes"] == 4 + 2


def test_compare_shows_what_one_large_weight_does():
    normal = {row["version"]: row for row in client.get("/compare").json()}
    ruined = {row["version"]: row for row in client.get("/compare?outlier=50").json()}
    assert list(normal) == ["v0", "v1", "v2", "v3"]
    assert ruined["v1"]["error"] > 4 * normal["v1"]["error"]
    assert ruined["v3"]["error"] < 1.2 * normal["v3"]["error"]


@pytest.mark.parametrize(
    "request_body", [{"weights": []}, {"weights": [1.0], "version": "v9"}, {"weights": [1e6], "version": "v3"}]
)
def test_a_bad_request_is_a_422(request_body):
    assert client.post("/quantize", json=request_body).status_code == 422


def test_compare_has_limits():
    assert client.get("/compare?count=0").status_code == 422
    assert client.get("/compare?outlier=-1").status_code == 422


def test_health():
    assert client.get("/health").json() == {"status": "ok"}
