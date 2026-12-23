"""POST /generate, GET /stats, GET /health.

The models are the small tables of models.py. So `time` and `speedup` are
counted (calls, and what a call costs), not measured with a clock.

Start it in labs/speculative-decoding:  uvicorn src.server:app --port 8000
"""

from __future__ import annotations

from threading import Lock
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .decoder import write
from .models import END, WORDS, Dice, at_temperature, big_model, decode, encode, small_model
from .speedup import Costs

app = FastAPI(title="Speculative decoding")

BIG = big_model()

# FastAPI runs requests in several threads, and all of them add to these.
_lock = Lock()
_totals = {"requests": 0, "tokens": 0, "target_calls": 0, "draft_calls": 0, "guessed": 0, "kept": 0}


class GenerateRequest(BaseModel):
    prompt: str = "the cat"
    version: Literal["v0", "v1", "v2", "v3"] = "v2"
    max_tokens: int = Field(default=40, ge=1, le=500)
    seed: int = 0
    temperature: float = Field(default=1.0, ge=0, le=2)
    K: int = Field(default=5, ge=0, le=20, description="guesses per call, v1 only")
    knows: float = Field(default=0.7, ge=0, le=1, description="1: the draft is a perfect copy")
    draft_cost: float = Field(default=0.2, ge=0, le=2, description="one call, the target is 1")
    batch: int = Field(default=1, ge=1, le=10_000, description="requests served together")


class GenerateResponse(BaseModel):
    text: str
    tokens: int
    target_calls: int
    draft_calls: int
    guessed: int
    kept: int
    time: float
    speedup: float


class StatsResponse(BaseModel):
    requests: int
    tokens: int
    target_calls: int
    draft_calls: int
    guessed: int
    kept: int
    tokens_per_call: float


class HealthResponse(BaseModel):
    status: str
    words: list[str]


@app.post("/generate")
def generate(request: GenerateRequest) -> GenerateResponse:
    try:
        prompt = encode(request.prompt)
        run = write(
            request.version,
            prompt,
            draft=at_temperature(small_model(BIG, request.knows), request.temperature),
            target=at_temperature(BIG, request.temperature),
            dice=Dice(request.seed),
            K=request.K,
            costs=Costs(draft=request.draft_cost, batch=request.batch),
            length=request.max_tokens,
            end=END,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    with _lock:
        _totals["requests"] += 1
        _totals["tokens"] += len(run.tokens)
        _totals["target_calls"] += run.target_calls
        _totals["draft_calls"] += run.draft_calls
        _totals["guessed"] += run.guessed
        _totals["kept"] += run.kept

    return GenerateResponse(
        text=decode(run.tokens),
        tokens=len(run.tokens),
        target_calls=run.target_calls,
        draft_calls=run.draft_calls,
        guessed=run.guessed,
        kept=run.kept,
        time=run.time,
        speedup=run.speedup,
    )


@app.get("/stats")
def stats() -> StatsResponse:
    with _lock:
        totals = dict(_totals)
    calls = totals["target_calls"]
    return StatsResponse(**totals, tokens_per_call=totals["tokens"] / calls if calls else 0.0)


@app.get("/health")
def health() -> HealthResponse:
    return HealthResponse(status="ok", words=WORDS)
