"""The tokenizer as a small HTTP server.

    POST /encode          {"text": "hello"}   -> {"tokens": [...], "token_strings": [...]}
    POST /decode          {"tokens": [...]}   -> {"text": "hello"}
    GET  /health                              -> {"status": "ok", "vocab_size": 1000}
    GET  /tokenizer.json                      the file, to tokenize without this server

Usage, in labs/tokenizer:

    python -m src.train          # once, it writes data/tokenizer.json
    uvicorn src.server:app       # http://127.0.0.1:8000, for this computer only
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from .v3_fast import FastBPETokenizer

DEFAULT_FILE = Path(__file__).parent.parent / "data" / "tokenizer.json"

tokenizer = FastBPETokenizer()


def tokenizer_file() -> Path:
    return Path(os.environ.get("TOKENIZER_FILE", DEFAULT_FILE))


@asynccontextmanager
async def lifespan(app: FastAPI):
    # No file, no server. Another tokenizer would answer with other numbers, and
    # a model that gets the wrong numbers does not complain. It just talks nonsense.
    if not tokenizer_file().exists():
        raise RuntimeError(f"{tokenizer_file()} is missing. Run this first: python -m src.train")
    tokenizer.load(str(tokenizer_file()))
    yield


app = FastAPI(title="BPE tokenizer", lifespan=lifespan)


class Text(BaseModel):
    text: str


class Tokens(BaseModel):
    tokens: list[int]


@app.post("/encode")
def encode(body: Text) -> dict:
    ids = tokenizer.encode(body.text)
    return {"tokens": ids, "token_strings": [tokenizer.token_to_str(i) for i in ids]}


@app.post("/decode")
def decode(body: Tokens) -> dict:
    try:
        return {"text": tokenizer.decode(body.tokens)}
    except KeyError as e:
        raise HTTPException(status_code=400, detail=f"there is no token {e}") from None


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "vocab_size": tokenizer.vocab_size}


@app.get("/tokenizer.json")
def file() -> FileResponse:
    return FileResponse(tokenizer_file(), media_type="application/json")
