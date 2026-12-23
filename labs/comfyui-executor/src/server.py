"""The executor behind the same HTTP paths as ComfyUI.

    uvicorn src.server:app

    POST /prompt         takes a workflow and gives back a prompt_id at once
    GET  /prompt         how many workflows are not done yet
    GET  /history/{id}   {} until it is done, then the names of the pictures
    GET  /view           a picture as a PNG file

One worker runs the workflows one after the other, as ComfyUI does. If every request
ran its own workflow, all of them would put their models into the memory of the same
GPU at the same moment.
"""

from __future__ import annotations

import queue
import threading
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

from .nodes import SavedImage, png
from .v0_dag import check
from .v2_offload import OffloadingExecutor

VRAM_MB = 12_000
HISTORY_SIZE = 100  # finished workflows whose pictures can still be fetched


class Worker(threading.Thread):
    """The only one who touches the executor and its GPU."""

    def __init__(self, executor: OffloadingExecutor) -> None:
        super().__init__(daemon=True)
        self.executor = executor
        self.waiting: queue.Queue = queue.Queue()
        self.history: dict[str, dict] = {}  # prompt_id -> what GET /history shows
        self.pictures: dict[str, dict[str, bytes]] = {}  # prompt_id -> file name -> PNG

    def run(self) -> None:
        while (job := self.waiting.get()) is not None:
            self.work(*job)
            self.waiting.task_done()

    def work(self, prompt_id: str, workflow: dict) -> None:
        try:
            results = self.executor.run(workflow)
        except Exception as error:  # a broken workflow must not stop the worker
            message = {"exception_type": type(error).__name__, "exception_message": str(error)}
            self.finish(prompt_id, "error", ["execution_error", message], {}, {})
            return
        outputs, pictures = {}, {}
        for node_id, result in results.items():
            saved = [value for value in result if isinstance(value, SavedImage)]
            if saved:
                images = [{"filename": s.filename, "subfolder": "", "type": "output"} for s in saved]
                outputs[node_id] = {"images": images}
                pictures.update({s.filename: png(s.pixels) for s in saved})
        cached = [node_id for what, node_id in self.executor.log if what == "cached"]
        self.finish(prompt_id, "success", ["execution_cached", {"nodes": cached}], outputs, pictures)

    def finish(self, prompt_id: str, status: str, message: list, outputs: dict, pictures: dict) -> None:
        while len(self.history) >= HISTORY_SIZE:
            oldest = next(iter(self.history))
            del self.history[oldest], self.pictures[oldest]
        self.pictures[prompt_id] = pictures
        self.history[prompt_id] = {
            "outputs": outputs,
            "status": {"status_str": status, "completed": status == "success", "messages": [message]},
        }


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.worker = Worker(OffloadingExecutor(VRAM_MB))
    app.state.worker.start()
    yield
    app.state.worker.waiting.put(None)


app = FastAPI(title="Node executor", lifespan=lifespan)


class PromptRequest(BaseModel):
    prompt: dict[str, dict]


@app.post("/prompt")
def submit(request: PromptRequest):
    try:
        check(request.prompt)
    except (KeyError, ValueError) as error:
        problem = {"type": "invalid_prompt", "message": str(error), "details": "", "extra_info": {}}
        return JSONResponse({"error": problem, "node_errors": {}}, status_code=400)
    prompt_id = str(uuid.uuid4())
    app.state.worker.waiting.put((prompt_id, request.prompt))
    return {"prompt_id": prompt_id, "node_errors": {}}


@app.get("/prompt")
def queue_length():
    return {"exec_info": {"queue_remaining": app.state.worker.waiting.unfinished_tasks}}


@app.get("/history/{prompt_id}")
def history(prompt_id: str):
    done = app.state.worker.history.get(prompt_id)
    return {prompt_id: done} if done else {}


@app.get("/view")
def view(filename: str):
    for pictures in list(app.state.worker.pictures.values()):
        if filename in pictures:
            return Response(pictures[filename], media_type="image/png")
    raise HTTPException(404, f"there is no picture {filename}")
