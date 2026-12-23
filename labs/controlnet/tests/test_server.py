"""The HTTP server."""

import base64
import io

import pytest
import torch
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from src.server import app
from src.world import colour_in, overlap, shape_in


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as client:
        yield client


def png(image: Image.Image) -> str:
    file = io.BytesIO()
    image.save(file, format="PNG")
    return base64.b64encode(file.getvalue()).decode()


def box(size: int) -> str:
    """The outline of a box, with lines one pixel wide."""
    image = Image.new("L", (size, size))
    unit = size // 16
    ImageDraw.Draw(image).rectangle((2 * unit, 3 * unit, 9 * unit - 1, 10 * unit - 1), outline=255)
    return png(image)


def generate(client, **request) -> torch.Tensor:
    answer = client.post("/generate", json=request)
    assert answer.status_code == 200, answer.text
    image = Image.open(io.BytesIO(base64.b64decode(answer.json()["picture"])))
    numbers = torch.tensor(list(image.tobytes()), dtype=torch.float32).view(1, 16, 16, 3)
    return numbers.permute(0, 3, 1, 2) / 127.5 - 1


@pytest.mark.parametrize("size", [16, 160])
def test_a_red_and_a_blue_box_in_the_same_place(client, size):
    drawn = torch.zeros(1, 1, 16, 16, dtype=torch.bool)
    drawn[0, 0, 3:10, 2:9] = True
    controls = [{"kind": "outline", "drawing": box(size)}]
    for number, word in enumerate(["red", "green", "blue"]):
        picture = generate(client, word=word, controls=controls, seed=1)
        assert colour_in(picture) == number
        assert overlap(shape_in(picture), drawn) > 0.7


def test_the_same_seed_gives_the_same_picture(client):
    assert torch.equal(generate(client, word="red", seed=1), generate(client, word="red", seed=1))
    assert not torch.equal(generate(client, word="red", seed=1), generate(client, word="red", seed=2))


def test_the_server_says_what_it_can_read(client):
    assert client.get("/controls").json() == ["outline", "depth"]


@pytest.mark.parametrize("request_", [
    {"word": "pink"},
    {"word": "red", "controls": [{"kind": "smell", "drawing": ""}]},
    {"word": "red", "controls": [{"kind": "outline", "drawing": "not base64!"}]},
    {"word": "red", "controls": [{"kind": "outline", "drawing": "bm90IGEgcGljdHVyZQ=="}]},
    {"word": "red", "controls": [{"kind": "outline", "drawing": png(Image.new("L", (3000, 1)))}]},
])
def test_mistakes(client, request_):
    assert client.post("/generate", json=request_).status_code == 422
