"""POST /evaluate, POST /compare, GET /interval, GET /health.

Start it in labs/llm-eval:  uvicorn src.server:app --port 8000
"""

from __future__ import annotations

from typing import Literal

import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .harness import Score, evaluate, judge, with_bars
from .questions import sums
from .toy_model import ToyModel, training_text
from .v2_error_bars import compare, wilson

app = FastAPI(title="LLM evaluation")


class Toy(BaseModel):
    skill: float = Field(0.75, ge=0, le=1)
    chatty: float = Field(0.0, ge=0, le=1)
    likes_a: float = Field(1.0, gt=0, le=100)
    seen: float = Field(0.0, ge=0, le=1, description="share of the test questions in its training text")


class EvaluateRequest(BaseModel):
    version: Literal["v0", "v1", "v2", "v3"] = "v3"
    questions: int = Field(2000, ge=1, le=5000)
    seed: int = 0
    a: Toy = Toy(skill=0.75, chatty=0.2)
    b: Toy = Toy(skill=0.70, seen=0.2)


class ScoreAnswer(BaseModel):
    right: int
    questions: int
    share: float
    low: float | None
    high: float | None


class EvaluateAnswer(BaseModel):
    verdict: str
    a: ScoreAnswer
    b: ScoreAnswer
    gap: float
    gap_low: float | None
    gap_high: float | None
    removed: int


class CompareRequest(BaseModel):
    """The results of your own two models, question by question."""

    a: list[bool] = Field(min_length=1, max_length=20_000)
    b: list[bool] = Field(min_length=1, max_length=20_000)
    seed: int = 0


class CompareAnswer(BaseModel):
    verdict: str
    a: ScoreAnswer
    b: ScoreAnswer
    gap: float
    gap_low: float
    gap_high: float
    luck: float


class Interval(BaseModel):
    low: float
    high: float


def score_answer(score: Score) -> ScoreAnswer:
    return ScoreAnswer(
        right=score.right, questions=score.count, share=score.share, low=score.low, high=score.high
    )


@app.post("/evaluate")
def evaluate_toys(request: EvaluateRequest) -> EvaluateAnswer:
    """Two toy models whose real quality you choose, judged by one version."""
    sheet = sums(request.questions, request.seed)
    leaked = {
        name: sheet.questions[: round(toy.seen * len(sheet.questions))]
        for name, toy in (("a", request.a), ("b", request.b))
    }
    models = [
        ToyModel(sheet.questions, toy.skill, number, toy.chatty, toy.likes_a, leaked[name])
        for number, (name, toy) in enumerate((("a", request.a), ("b", request.b)))
    ]
    documents = training_text(leaked["a"]) + training_text(leaked["b"])
    report = evaluate(request.version, *models, sheet, documents, request.seed)
    return EvaluateAnswer(
        verdict=report.verdict,
        a=score_answer(report.a),
        b=score_answer(report.b),
        gap=report.b.share - report.a.share,
        gap_low=report.gap.low if report.gap else None,
        gap_high=report.gap.high if report.gap else None,
        removed=report.removed,
    )


@app.post("/compare")
def compare_results(request: CompareRequest) -> CompareAnswer:
    """Is b better than a? Both must have answered the same questions."""
    if len(request.a) != len(request.b):
        raise HTTPException(status_code=422, detail="a and b must be results for the same questions")
    gap = compare(request.a, request.b, np.random.default_rng(request.seed))
    return CompareAnswer(
        verdict=judge(gap),
        a=score_answer(with_bars(request.a)),
        b=score_answer(with_bars(request.b)),
        gap=gap.mean,
        gap_low=gap.low,
        gap_high=gap.high,
        luck=gap.luck,
    )


@app.get("/interval")
def interval(right: int, count: int) -> Interval:
    """Error bars for one score."""
    if not 0 <= right <= count:
        raise HTTPException(status_code=422, detail="right must lie between 0 and count")
    low, high = wilson(right, count)
    return Interval(low=low, high=high)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
