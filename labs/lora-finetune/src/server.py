"""The lab as a small HTTP server, with v3: one model, many customers.

  POST /train     {"customer": "harbour", "samples": [{"prompt": "...", "answer": "..."}]}
  POST /generate  {"customer": "harbour", "prompt": "where is my order?"}
  GET  /stats
  GET  /health

  python -m src.server --port 8000

The model is the toy. With LORA_BASE_MODEL=gpt2 it is GPT-2 (500 MB, downloaded
the first time). With LORA_ADAPTERS=<folder> the customers are still there after
a restart. The customer is a part of every request. "Switch to harbour" and then
"generate" as two requests could not work: somebody else can come in between.

It listens on this computer only: there is no login.
"""

from __future__ import annotations

import argparse
import os
import threading
from collections.abc import Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path

import torch
import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from . import toy
from .dataset import Example, instruction_prompt, to_rows
from .v1_lora import Adapter, finetune, no_strips
from .v3_batch import BatchServer

PLAIN = "plain"     # the customer without strips


@dataclass
class Base:
    """The model that everybody shares, and how it likes to be trained."""
    name: str
    model: object
    tokenizer: object
    targets: tuple[str, ...]
    form: Callable[[str], str]      # the same for training and for asking
    how: dict


def load_base(name: str) -> Base:
    if name == "toy":
        torch.set_num_threads(1)    # its matrix is tiny, more threads only get in each other's way
        return Base(
            name, toy.base_model(), toy.ToyTokenizer(), toy.TARGETS, form=str,
            how={"rank": 4, "alpha": 8.0, "steps": 100, "lr": 0.02},
        )

    from transformers import AutoModelForCausalLM, AutoTokenizer
    tokenizer = AutoTokenizer.from_pretrained(name)
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token_id = tokenizer.eos_token_id
    targets = tuple(os.environ.get("LORA_TARGETS", "c_attn").split(","))
    return Base(
        name, AutoModelForCausalLM.from_pretrained(name).eval(), tokenizer, targets, form=instruction_prompt,
        how={"rank": 8, "alpha": 16.0, "steps": 40, "lr": 1e-3, "batch_size": 2, "accumulate": 2,
             "pad_id": tokenizer.pad_token_id},
    )


class Lab:
    """The base, the customers, and the thread that does the passes."""

    def __init__(self, base: Base, folder: Path | None):
        self.base = base
        self.folder = folder
        self.server = BatchServer(base.model, base.tokenizer, base.targets, slots=17, rank=base.how["rank"])
        self.server.add(PLAIN, no_strips(self.server.frozen))
        self.one_training = threading.Lock()
        if folder:
            folder.mkdir(parents=True, exist_ok=True)
            for file in sorted(folder.glob("*.pt")):
                self.server.add(file.stem, Adapter.load(file))

    def train(self, customer: str, examples: list[Example], steps: int | None):
        how = dict(self.base.how)
        if steps:
            how["steps"] = steps
        rows = to_rows(examples, self.base.tokenizer)
        with self.one_training:
            adapter, run = finetune(self.base.model, rows, self.base.targets, **how)
        self.server.add(customer, adapter)
        if self.folder:
            adapter.save(self.folder / f"{customer}.pt")
        return adapter, run


@asynccontextmanager
async def lifespan(app: FastAPI):
    folder = os.environ.get("LORA_ADAPTERS")
    app.state.lab = Lab(load_base(os.environ.get("LORA_BASE_MODEL", "toy")), Path(folder) if folder else None)
    app.state.lab.server.start()
    yield
    app.state.lab.server.stop()


app = FastAPI(title="LoRA lab", lifespan=lifespan)


class Sample(BaseModel):
    prompt: str = Field(min_length=1)
    answer: str = Field(min_length=1)


class TrainRequest(BaseModel):
    customer: str = Field(pattern="^[a-z0-9-]{1,40}$")      # it becomes the name of a file
    samples: list[Sample] = Field(min_length=1)
    steps: int | None = Field(default=None, ge=1, le=1000)


class TrainAnswer(BaseModel):
    customer: str
    first_loss: float
    last_loss: float
    trained_numbers: int
    frozen_numbers: int


class GenerateRequest(BaseModel):
    customer: str = PLAIN
    prompt: str = Field(min_length=1)
    max_words: int = Field(default=20, ge=1, le=200)


class GenerateAnswer(BaseModel):
    customer: str
    text: str


class Stats(BaseModel):
    base_model: str
    customers: list[str]
    passes: int             # times that a batch went through the model
    words: int              # words that came out of them
    most_together: int      # the biggest batch so far


# These are ordinary functions, so FastAPI runs each request in a thread of its own.

@app.post("/train")
def train(request: TrainRequest) -> TrainAnswer:
    lab: Lab = app.state.lab
    if request.customer == PLAIN:
        raise HTTPException(409, f"{PLAIN!r} is the model without strips")
    examples = [Example(lab.base.form(sample.prompt), sample.answer) for sample in request.samples]
    try:
        _, run = lab.train(request.customer, examples, request.steps)
    except ValueError as error:
        raise HTTPException(422, str(error))
    except RuntimeError as error:
        raise HTTPException(409, str(error))
    return TrainAnswer(
        customer=request.customer,
        first_loss=run.losses[0],
        last_loss=run.losses[-1],
        trained_numbers=run.learned,
        frozen_numbers=lab.server.base_numbers,
    )


@app.post("/generate")
def generate(request: GenerateRequest) -> GenerateAnswer:
    lab: Lab = app.state.lab
    if request.customer not in lab.server.slot_of:
        raise HTTPException(404, f"no customer is called {request.customer!r}")
    try:
        text = lab.server.answer(request.customer, lab.base.form(request.prompt), request.max_words)
    except ValueError as error:
        raise HTTPException(422, str(error))
    return GenerateAnswer(customer=request.customer, text=text)


@app.get("/stats")
def stats() -> Stats:
    lab: Lab = app.state.lab
    server = lab.server
    return Stats(
        base_model=lab.base.name,
        customers=sorted(server.slot_of),
        passes=server.passes,
        words=server.words,
        most_together=server.most_together,
    )


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    uvicorn.run(app, host="127.0.0.1", port=parser.parse_args().port)
