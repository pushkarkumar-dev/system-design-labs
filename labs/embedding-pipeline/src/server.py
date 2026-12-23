"""
The pipeline as a small web service.

    python -m uvicorn src.server:app --port 8000

    POST /embed            {"texts": [...], "model": null}   v1: trays and memory
    POST /embed/v0         {"texts": [...]}                  v0: one run for each text
    POST /v1/embeddings    the format of OpenAI, for Spring AI and others
    POST /documents        {"documents": {"id": "text"}}
    POST /search           {"question": "...", "k": 5}
    POST /upgrade          {"model": "all-MiniLM-L12-v2"}, then /upgrade/fill, then /upgrade/switch

The handlers are plain functions, so each request runs in a thread of its own. That is what
lets texts of different requests meet on one tray.
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from src.models import SMALL
from src.pipeline import Pipeline
from src.v2_versioned import NotReady

pipeline: Pipeline | None = None  # tests put their own here


@asynccontextmanager
async def lifespan(app: FastAPI):
    global pipeline
    if pipeline is None:
        pipeline = Pipeline(model=os.environ.get("EMBED_MODEL", SMALL))
    yield
    pipeline.stop()
    pipeline = None


app = FastAPI(title="embedding-pipeline", lifespan=lifespan)


class Texts(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=256)
    model: str | None = None


class OpenAiRequest(BaseModel):
    input: str | list[str]
    model: str | None = None


class Documents(BaseModel):
    documents: dict[str, str]


class Question(BaseModel):
    question: str = Field(min_length=1)
    k: int = Field(default=5, ge=1, le=50)


class Upgrade(BaseModel):
    model: str


@app.exception_handler(NotReady)
def not_ready(request: Request, problem: NotReady) -> JSONResponse:
    return JSONResponse({"detail": str(problem)}, status_code=409)


def embed_with(name: str | None, texts: list[str]):
    try:
        return pipeline.store.embed(texts, name)
    except KeyError:
        raise HTTPException(404, f"no model {name!r} is loaded") from None


def reply(model: str, vectors) -> dict:
    return {"model": model, "dimension": int(vectors.shape[1]), "embeddings": vectors.tolist()}


@app.post("/embed")
def embed(asked: Texts) -> dict:
    return reply(*embed_with(asked.model, asked.texts))


@app.post("/embed/v0")
def embed_one_by_one(asked: Texts) -> dict:
    one = pipeline.one_by_one
    return reply(one.model.name, one.embed(asked.texts))


@app.post("/v1/embeddings")
def openai_format(asked: OpenAiRequest) -> dict:
    texts = [asked.input] if isinstance(asked.input, str) else asked.input
    if not texts:
        raise HTTPException(400, "input is empty")
    model, vectors = embed_with(asked.model, texts)
    tokens = pipeline.store.batchers[model].model.tokens(texts)
    data = [{"object": "embedding", "index": i, "embedding": v.tolist()} for i, v in enumerate(vectors)]
    usage = {"prompt_tokens": tokens, "total_tokens": tokens}
    return {"object": "list", "data": data, "model": model, "usage": usage}


@app.post("/documents")
def add_documents(new: Documents) -> dict:
    for doc, text in new.documents.items():
        pipeline.store.add(doc, text)
    return {"documents": len(pipeline.store.texts)}


@app.post("/search")
def search(asked: Question) -> dict:
    found = pipeline.store.search(asked.question, asked.k)
    results = [{"id": doc, "text": pipeline.store.texts[doc], "score": score} for doc, score in found]
    return {"model": pipeline.store.live.model, "results": results}


@app.post("/upgrade")
def upgrade(asked: Upgrade) -> dict:
    try:
        pipeline.upgrade(asked.model)
    except KeyError:
        raise HTTPException(404, f"unknown model {asked.model!r}") from None
    return {"next": asked.model, "missing": len(pipeline.store.missing())}


@app.post("/upgrade/fill")
def fill() -> dict:
    if pipeline.store.next is None:
        raise NotReady("no new index is being filled")
    return {"missing": pipeline.store.fill()}


@app.post("/upgrade/switch")
def switch() -> dict:
    pipeline.store.switch()
    return {"live": pipeline.store.live.model}


@app.get("/health")
def health() -> dict:
    store, memory = pipeline.store, pipeline.memory
    return {
        "status": "ok",
        "live": store.live.model,
        "next": store.next.model if store.next else None,
        "documents": len(store.texts),
        "memory": {"hits": memory.hits, "misses": memory.misses},
    }
