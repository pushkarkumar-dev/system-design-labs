"""The lab as a small HTTP server, with v3: a word, and as many drawings as you like.

  POST /generate   {"word": "red", "seed": 1,
                    "controls": [{"kind": "outline", "drawing": "<PNG in base64>", "scale": 1}]}
  GET  /controls
  GET  /health

  python -m src.server --port 8000

The answer has the picture as a PNG in base64, 16 x 16 pixels. A drawing is a
PNG in grey, of any size. "outline" wants white lines on black. "depth" wants
the floor bright where it is near and the wall black.

It listens on this computer only: there is no login.
"""

from __future__ import annotations

import argparse
import base64
import io
from contextlib import asynccontextmanager
from typing import Literal

import torch
import torch.nn.functional as F
import uvicorn
from fastapi import FastAPI, HTTPException
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field

from . import v3_many
from .diffusion import draw, pure_noise
from .training import base_model, trained_control
from .world import SIZE, WORDS

LARGEST = 2048      # pixels on a side


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.base = base_model()
    app.state.controls = {kind: trained_control(app.state.base, kind) for kind in ("outline", "depth")}
    yield


app = FastAPI(title="ControlNet lab", lifespan=lifespan)


class Control(BaseModel):
    kind: Literal["outline", "depth"]
    drawing: str = Field(max_length=4_000_000)
    scale: float = Field(default=1.0, ge=0, le=2)


class GenerateRequest(BaseModel):
    word: Literal["red", "green", "blue"]
    controls: list[Control] = Field(default=[], max_length=4)
    seed: int = 0
    steps: int = Field(default=20, ge=2, le=100)


class Picture(BaseModel):
    picture: str


# These are ordinary functions, so FastAPI runs each request in a thread of its own.

@app.post("/generate")
def generate(request: GenerateRequest) -> Picture:
    controls = [
        (app.state.controls[control.kind], read_drawing(control), control.scale)
        for control in request.controls
    ]
    word = torch.tensor([WORDS.index(request.word)])

    def guess_noise(x, time):
        return v3_many.guess_noise(app.state.base, controls, x, time, word)

    [picture] = draw(guess_noise, pure_noise(1, request.seed), request.steps)
    return Picture(picture=to_png(picture))


@app.get("/controls")
def controls() -> list[str]:
    return list(app.state.controls)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


def read_drawing(control: Control) -> torch.Tensor:
    try:
        image = Image.open(io.BytesIO(base64.b64decode(control.drawing, validate=True)))
        if max(image.size) > LARGEST:
            raise ValueError(f"a drawing may be {LARGEST} x {LARGEST} pixels at most")
        grey = torch.frombuffer(bytearray(image.convert("L").tobytes()), dtype=torch.uint8)
    except (ValueError, OSError, UnidentifiedImageError) as error:
        raise HTTPException(422, f"cannot read the drawing: {error}")
    grey = grey.view(1, 1, image.height, image.width).float() / 255
    if control.kind == "outline":
        # The brightest pixel counts. The mean would make a thin line disappear.
        return (F.adaptive_max_pool2d(grey, SIZE) > 0.5).float()
    return F.adaptive_avg_pool2d(grey, SIZE)


def to_png(picture: torch.Tensor) -> str:
    numbers = ((picture.clamp(-1, 1) + 1) * 127.5).round().byte()
    image = Image.fromarray(numbers.permute(1, 2, 0).numpy())
    file = io.BytesIO()
    image.save(file, format="PNG")
    return base64.b64encode(file.getvalue()).decode()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    uvicorn.run(app, host="127.0.0.1", port=parser.parse_args().port)
