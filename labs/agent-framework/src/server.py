"""
The agent behind HTTP.

    uvicorn src.server:app --port 8001

  POST /run      ask one of the four versions a question
  GET  /tools    the tools it can use
  GET  /health

There is no language model here. src/script.py plays its part, so it runs without a key.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import FastAPI
from pydantic import BaseModel, Field

from src.agent import SHOP, ask
from src.script import demo_model

app = FastAPI(title="Agent framework")


class Question(BaseModel):
    query: str
    version: Literal["v0", "v1", "v2", "v3"] = "v3"
    max_steps: int = Field(10, ge=1, le=50)
    max_tokens: int | None = Field(None, ge=1)


class Answer(BaseModel):
    answer: str | None  # None: the run was stopped
    stopped: str | None
    version: str
    model_calls: int
    tokens_sent: int


class ToolInfo(BaseModel):
    name: str
    description: str
    parameters: dict[str, Any]


# A plain def: FastAPI runs it in a thread, so a slow agent does not hold up the others.
@app.post("/run")
def run(question: Question) -> Answer:
    result = ask(
        question.version,
        question.query,
        demo_model,
        budget=question.max_tokens,
        max_steps=question.max_steps,
    )
    return Answer(
        answer=result.answer,
        stopped=result.stopped,
        version=question.version,
        model_calls=len(result.meter.prompts),
        tokens_sent=result.meter.sent,
    )


@app.get("/tools")
def tools() -> list[ToolInfo]:
    return [ToolInfo(name=t.name, description=t.function.__doc__, parameters=t.parameters) for t in SHOP]


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
