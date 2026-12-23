"""POST /optimize, POST /answer, GET /health.

Start it in labs/prompt-optimization:  uvicorn src.server:app --port 8000

The server keeps nothing between two requests. /optimize returns the prompt, and
whoever wants an answer sends it along with the ticket.
"""

from __future__ import annotations

from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .optimizer import optimize
from .tickets import Example, shop
from .toy_llm import toy_llm
from .v0_instruction import INSTRUCTION, Prompt, answer
from .v3_honest_search import OutOfCalls

app = FastAPI(title="Prompt optimizer")


class Demo(BaseModel):
    ticket: str
    team: str


class PromptModel(BaseModel):
    instruction: str = INSTRUCTION
    demos: list[Demo] = Field([], max_length=20)


class OptimizeRequest(BaseModel):
    version: Literal["v0", "v1", "v2", "v3"] = "v3"
    trials: int = Field(10, ge=1, le=200)
    calls: int = Field(5000, ge=1, le=10_000)
    seed: int = 0


class OptimizeAnswer(BaseModel):
    prompt: PromptModel
    says: float
    truth: float
    trials: int
    calls: int


class AnswerRequest(BaseModel):
    prompt: PromptModel = PromptModel()
    ticket: str = Field(min_length=1, max_length=2000)


class Answer(BaseModel):
    team: str


@app.post("/optimize")
def optimize_prompt(request: OptimizeRequest) -> OptimizeAnswer:
    """Finds a prompt for the tickets of the invented shop."""
    data = shop(request.seed)
    try:
        result = optimize(request.version, toy_llm, data, request.seed, request.trials, request.calls)
    except (OutOfCalls, ValueError) as problem:
        raise HTTPException(status_code=422, detail=str(problem)) from problem
    demos = [Demo(ticket=demo.ticket, team=demo.team) for demo in result.prompt.demos]
    return OptimizeAnswer(
        prompt=PromptModel(instruction=result.prompt.instruction, demos=demos),
        says=result.says,
        truth=result.truth,
        trials=result.trials,
        calls=result.calls,
    )


@app.post("/answer")
def answer_ticket(request: AnswerRequest) -> Answer:
    """One ticket, one call of the model."""
    demos = tuple(Example(demo.ticket, demo.team) for demo in request.prompt.demos)
    return Answer(team=answer(toy_llm, Prompt(request.prompt.instruction, demos), request.ticket))


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
