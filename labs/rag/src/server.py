"""
The library as a small web service.

    uvicorn src.server:app --port 8000

    POST /ingest   {"documents": ["..."]}
    POST /search   {"question": "...", "version": "v3", "top_k": 3}
    POST /query    the same, and the language model answers from the passages

The handlers are plain functions, so each request runs in a thread of its own, and /health
answers while a search is running. With "async def" they would block everybody else.
"""

from __future__ import annotations

from threading import Lock
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from src import answer
from src.eval import VERSIONS
from src.library import Library
from src.models import Models

app = FastAPI(title="rag")
library = Library(Models())
one_at_a_time = Lock()  # a search needs all processor cores, and the models are not made for two threads


class Documents(BaseModel):
    documents: list[str]


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    version: Literal["v0", "v1", "v2", "v3"] = "v3"
    top_k: int = Field(default=3, ge=1, le=20)


@app.post("/ingest")
def ingest(new: Documents) -> dict:
    with one_at_a_time:
        added = library.add(new.documents)
        return {"passages_added": added, "passages": len(library.passages)}


@app.post("/search")
def search(asked: Question) -> dict:
    with one_at_a_time:
        found = VERSIONS[asked.version].find(library, asked.question, asked.top_k)
        passages = [
            {"document": library.passages[one.index].document, "text": library.text(one), "score": one.score}
            for one in found
        ]
    return {"version": asked.version, "passages": passages}


@app.post("/query")
def query(asked: Question) -> dict:
    found = search(asked)
    try:  # outside of the lock: the language model takes seconds
        text = answer.answer(asked.question, [one["text"] for one in found["passages"]])
    except answer.ModelDown as problem:
        raise HTTPException(502, str(problem)) from problem
    return {"answer": text, **found}


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "documents": library.documents, "passages": len(library.passages)}
