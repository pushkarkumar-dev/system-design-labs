"""POST /quantize, GET /compare, GET /health.

Start it in labs/model-quantizer:  uvicorn src.server:app --port 8000
"""

from __future__ import annotations

from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .schemes import VERSIONS, Result, bell_curve, run

app = FastAPI(title="Model quantizer")


class QuantizeRequest(BaseModel):
    weights: list[float] = Field(min_length=1, max_length=65_536)
    version: Literal["v0", "v1", "v2", "v3"] = "v3"


class Measured(BaseModel):
    version: str
    bytes: int
    bits_per_weight: float
    times_smaller: float
    error: float
    worst: float


class QuantizeResponse(Measured):
    restored: list[float]


def measured(version: str, result: Result) -> dict:
    return dict(
        version=version,
        bytes=result.size,
        bits_per_weight=result.bits_per_weight,
        times_smaller=result.times_smaller,
        error=result.error,
        worst=result.worst,
    )


@app.post("/quantize")
def quantize(request: QuantizeRequest) -> QuantizeResponse:
    """Your own weights through one version."""
    try:
        result = run(request.version, request.weights)
    except ValueError as problem:
        raise HTTPException(status_code=422, detail=str(problem)) from problem
    return QuantizeResponse(restored=result.restored.tolist(), **measured(request.version, result))


@app.get("/compare")
def compare(count: int = 4096, outlier: float = 0.0, seed: int = 0) -> list[Measured]:
    """The same weights through all versions: a bell curve, and one weight that
    is `outlier` times as large as a normal one."""
    if not (1 <= count <= 1_000_000 and 0 <= outlier <= 1000):
        raise HTTPException(status_code=422, detail="count: 1 to 1000000, outlier: 0 to 1000")
    weights = bell_curve(count, outlier, seed)
    return [Measured(**measured(version, run(version, weights))) for version in VERSIONS]


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
