"""The lab as a small HTTP server, with v3: one model, and a small file for every dog.

  POST /train            {"pictures": [[-1.1, 0.02], [-1.05, 0.0]]}
  GET  /status/{job_id}
  POST /draw             {"adapter": "<job_id>", "caption": "a sks dog", "count": 50}
  GET  /adapters
  GET  /health

  python -m src.server --port 8000

Training takes longer than a request should. So /train answers at once with the
id of a job, and /status says how far it is. One job trains at a time, the
others wait in line. With SD_ADAPTERS=<folder> the files survive a restart.

It listens on this computer only: there is no login.
"""

from __future__ import annotations

import argparse
import os
import tempfile
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

import torch
import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from . import v3_lora
from .diffusion import draw
from .base import base_model


class Job(BaseModel):
    job_id: str
    status: str = "queued"          # queued, running, done, failed
    step: int = 0
    steps: int
    loss: float | None = None       # mean of the last steps: one alone is mostly noise
    trained_numbers: int = 0
    all_numbers: int = 0
    error: str | None = None


class Lab:
    def __init__(self, folder: Path):
        self.folder = folder
        self.base = base_model()
        self.lock = threading.Lock()        # guards the two below
        self.jobs: dict[str, Job] = {}
        self.models = {file.stem: v3_lora.load(self.base, file) for file in sorted(folder.glob("*.pt"))}
        self.trainer = ThreadPoolExecutor(max_workers=1)

    def submit(self, pictures: torch.Tensor, steps: int, rank: int) -> Job:
        job = Job(job_id=uuid.uuid4().hex, steps=steps)
        with self.lock:
            self.jobs[job.job_id] = job
        self.trainer.submit(self.run, job.job_id, pictures, steps, rank)
        return job

    def run(self, job_id: str, pictures: torch.Tensor, steps: int, rank: int) -> None:
        recent: list[float] = []

        def on_step(step: int, loss: float) -> None:
            recent.append(loss)
            del recent[:-50]
            self.change(job_id, step=step, loss=sum(recent) / len(recent))

        self.change(job_id, status="running")
        try:
            model = v3_lora.teach(self.base, pictures, rank=rank, alpha=rank, steps=steps, on_step=on_step)
            v3_lora.save(model, self.folder / f"{job_id}.pt")
        except Exception as error:
            self.change(job_id, status="failed", error=str(error))
            raise
        learn, everything = v3_lora.count(model)
        with self.lock:
            self.models[job_id] = model
        self.change(job_id, status="done", trained_numbers=learn, all_numbers=everything)

    def change(self, job_id: str, **news) -> None:
        """Puts a new Job in place of the old one. Whoever reads the old one sees no half of a change."""
        with self.lock:
            self.jobs[job_id] = self.jobs[job_id].model_copy(update=news)


@asynccontextmanager
async def lifespan(app: FastAPI):
    with tempfile.TemporaryDirectory() as temporary:
        folder = Path(os.environ.get("SD_ADAPTERS") or temporary)
        folder.mkdir(parents=True, exist_ok=True)
        app.state.lab = Lab(folder)
        yield
        app.state.lab.trainer.shutdown(cancel_futures=True)


app = FastAPI(title="Teach a picture model your dog", lifespan=lifespan)

Dot = Annotated[list[Annotated[float, Field(ge=-10, le=10)]], Field(min_length=2, max_length=2)]


class TrainRequest(BaseModel):
    pictures: list[Dot] = Field(min_length=1, max_length=100)
    steps: int = Field(default=400, ge=1, le=5000)
    rank: int = Field(default=4, ge=1, le=64)


class DrawRequest(BaseModel):
    adapter: str | None = None      # the id of a job, or nothing for the model as it was
    caption: str = "a dog"
    count: int = Field(default=50, ge=1, le=1000)
    seed: int = 0


class Drawn(BaseModel):
    pictures: list[Dot]


class AdapterInfo(BaseModel):
    job_id: str
    size_bytes: int


# These are ordinary functions, so FastAPI runs each request in a thread of its own.

@app.post("/train", status_code=202)
def train(request: TrainRequest) -> Job:
    return app.state.lab.submit(torch.tensor(request.pictures), request.steps, request.rank)


@app.get("/status/{job_id}")
def status(job_id: str) -> Job:
    job = app.state.lab.jobs.get(job_id)
    if job is None:
        raise HTTPException(404, f"there is no job {job_id!r}")
    return job


@app.post("/draw")
def draw_pictures(request: DrawRequest) -> Drawn:
    lab: Lab = app.state.lab
    model = lab.models.get(request.adapter) if request.adapter else lab.base
    if model is None:
        raise HTTPException(404, f"there is no adapter {request.adapter!r}")
    try:
        dots = draw(model, request.caption, request.count, request.seed)
    except ValueError as error:
        raise HTTPException(422, str(error))
    return Drawn(pictures=dots.tolist())


@app.get("/adapters")
def adapters() -> list[AdapterInfo]:
    files = sorted(app.state.lab.folder.glob("*.pt"))
    return [AdapterInfo(job_id=file.stem, size_bytes=file.stat().st_size) for file in files]


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    uvicorn.run(app, host="127.0.0.1", port=parser.parse_args().port)
