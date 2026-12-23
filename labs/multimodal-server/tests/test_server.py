import base64

import pytest
from fastapi.testclient import TestClient

from src.pictures import Picture
from src.server import app

from .conftest import MENU

client = TestClient(app)


def url(picture: Picture) -> str:
    return "data:image/png;base64," + base64.b64encode(picture.png()).decode("ascii")


def ask(text: str, picture_url: str, model: str = "tiny-v3"):
    content = [{"type": "text", "text": text},
               {"type": "image_url", "image_url": {"url": picture_url}}]
    return client.post("/v1/chat/completions",
                       json={"model": model, "messages": [{"role": "user", "content": content}]})


def said(response) -> str:
    return response.json()["choices"][0]["message"]["content"]


def test_health_and_models():
    assert client.get("/health").json() == {"status": "ok"}
    names = [m["id"] for m in client.get("/v1/models").json()["data"]]
    assert names == ["tiny-v0", "tiny-v1", "tiny-v2", "tiny-v3"]


@pytest.mark.parametrize("version", ["tiny-v1", "tiny-v2", "tiny-v3"])
def test_reads_the_row_that_is_asked_for(version):
    response = ask("What is in row 2?", url(Picture.of(MENU)), version)
    assert response.status_code == 200
    assert said(response) == "DOGS"


def test_usage_counts_the_picture_and_the_work():
    picture = url(Picture.of(["ZERO", "ONE", "TWO", "SIX"]))
    first = ask("row 1", picture).json()["usage"]
    again = ask("row 2", picture).json()["usage"]
    assert first["prompt_tokens"] == 16 + 3 and first["completion_tokens"] == 4
    assert first["places_computed"] == 22 and again["places_computed"] == 6


@pytest.mark.parametrize("text, picture_url, words", [
    ("row 2", "https://example.com/cat.png", "has to come in the request"),
    ("row 2", "data:image/png;base64,bm90IGEgcG5n", "cannot be read"),
    ("what is this?", url(Picture.of(MENU)), "row 1"),
    ("row 9", url(Picture.of(MENU)), "row 1"),
])
def test_what_it_cannot_do_is_400_with_a_sentence(text, picture_url, words):
    response = ask(text, picture_url)
    assert response.status_code == 400
    assert words in response.json()["detail"]


def test_no_picture_is_400():
    response = client.post("/v1/chat/completions",
                           json={"messages": [{"role": "user", "content": "row 1"}]})
    assert response.status_code == 400


def test_an_unknown_model_is_404():
    assert ask("row 1", url(Picture.of(MENU)), "gpt-4o").status_code == 404
