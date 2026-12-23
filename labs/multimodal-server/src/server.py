"""The server: the request format of OpenAI's chat completions, for pictures.

    python -m uvicorn src.server:app --port 8000

It answers one kind of question, "row 2", about one kind of picture, a board of
4 x 4 letters as a PNG of 56 x 56 pixels. The model behind it is tiny (src/model.py).
`model` in the request picks the version: tiny-v0, tiny-v1, tiny-v2 or tiny-v3.
There is no streaming, and a web address as `image_url` is refused: nothing is fetched.
"""

from __future__ import annotations

import base64
import binascii
import re
import threading
import time
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from . import v0_one_vector, v1_squares, v2_kv_cache, v3_picture_cache
from .model import QUESTION, load_model
from .pictures import SQUARES, Picture

VERSIONS = {
    "tiny-v0": v0_one_vector.answer,
    "tiny-v1": v1_squares.answer,
    "tiny-v2": v2_kv_cache.answer,
    "tiny-v3": v3_picture_cache.answer,
}
ASKS_FOR_A_ROW = re.compile(r"\brow\s*([1-4])\b", re.IGNORECASE)


class Message(BaseModel):
    role: str
    content: str | list[dict[str, Any]]


class ChatRequest(BaseModel):
    model: str = "tiny-v3"
    messages: list[Message]


def read(messages: list[Message]) -> tuple[int, Picture]:
    """The row that is asked for and the picture, from the last message of the user."""
    last = next((m for m in reversed(messages) if m.role == "user"), None)
    if last is None:
        raise ValueError("there is no message from the user")
    parts = last.content if isinstance(last.content, list) else [{"type": "text", "text": last.content}]
    text = " ".join(str(p.get("text", "")) for p in parts if p.get("type") == "text")
    urls = [str((p.get("image_url") or {}).get("url", "")) for p in parts if p.get("type") == "image_url"]
    if len(urls) != 1:
        raise ValueError("send one picture with the question")
    if not urls[0].startswith("data:image/png;base64,"):
        raise ValueError("the picture has to come in the request, as data:image/png;base64,...")
    asked = ASKS_FOR_A_ROW.search(text)
    if asked is None:
        raise ValueError('this model answers one question: "row 1" to "row 4"')
    try:
        data = base64.b64decode(urls[0].split(",", 1)[1], validate=True)
        picture = Picture.from_png(data)
    except (binascii.Error, OSError) as broken:
        raise ValueError("the picture cannot be read") from broken
    return int(asked.group(1)), picture


app = FastAPI(title="multimodal-server")
model = load_model()
cache = v3_picture_cache.PictureCache()
one_at_a_time = threading.Lock()      # one model and one cache for all requests


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/v1/models")
def models() -> dict:
    return {"object": "list", "data": [{"id": name, "object": "model"} for name in VERSIONS]}


@app.post("/v1/chat/completions")
def chat(request: ChatRequest) -> dict:
    if request.model not in VERSIONS:
        raise HTTPException(404, f"no model {request.model!r}, there are: {', '.join(VERSIONS)}")
    try:
        row, picture = read(request.messages)
    except ValueError as wrong:
        raise HTTPException(400, str(wrong)) from wrong

    with one_at_a_time:
        before = model.computed
        if request.model == "tiny-v3":
            said = v3_picture_cache.answer(model, cache, picture, row)
        else:
            said = VERSIONS[request.model](model, picture, row)
        computed = model.computed - before

    of_the_picture = 1 if request.model == "tiny-v0" else SQUARES
    prompt = of_the_picture + QUESTION
    return {
        "id": f"chatcmpl-{time.time_ns()}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": request.model,
        "choices": [{"index": 0, "finish_reason": "stop",
                     "message": {"role": "assistant", "content": said}}],
        "usage": {"prompt_tokens": prompt, "completion_tokens": len(said),
                  "total_tokens": prompt + len(said),
                  "places_computed": computed},   # not part of OpenAI's format
    }
