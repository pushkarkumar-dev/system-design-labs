"""The engine behind HTTP, on the route of OpenAI's API, so that ready-made clients can use it.

    python -m src.server --version 3 --port 8000

    POST /v1/chat/completions   {"messages": [...], "max_tokens": 50, "stream": true}
    GET  /stats                 what the engine is doing
    GET  /health

One thread owns the engine, and nobody else touches it. What the others want goes into its
inbox, and it looks there between two passes.

GPT-2 is not a chat model. It goes on with the text it gets, so do not expect answers.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import queue
import threading
import time
from collections.abc import AsyncIterator, Callable
from concurrent.futures import Future
from contextlib import aclosing
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi import Request as Http
from fastapi.responses import StreamingResponse
from pydantic import AliasChoices, BaseModel, ConfigDict, Field

from . import build
from .engine import Engine, Request


class Message(BaseModel):
    role: str
    content: str


class StreamOptions(BaseModel):
    """What a client can ask for in a stream: at its end, one more piece with the count of the tokens."""

    model_config = ConfigDict(extra="forbid")

    include_usage: bool = False


class Ask(BaseModel):
    """The part of OpenAI's request that this engine knows. Any other field is refused: a
    misspelled max_tokens should not pass in silence."""

    model_config = ConfigDict(extra="forbid")

    model: str = "gpt2"
    messages: list[Message]
    max_tokens: int = Field(100, validation_alias=AliasChoices("max_tokens", "max_completion_tokens"))
    temperature: float = Field(0.0, ge=0)
    seed: int = 0
    stream: bool = False
    stream_options: StreamOptions | None = None


def usage(request: Request) -> dict:
    read, written = len(request.prompt), len(request.answer)
    return {"prompt_tokens": read, "completion_tokens": written, "total_tokens": read + written}


class Worker(threading.Thread):
    """The only thread that touches the engine."""

    def __init__(self, engine: Engine) -> None:
        super().__init__(daemon=True)
        self.engine = engine
        self.inbox: queue.SimpleQueue[Callable[[], None]] = queue.SimpleQueue()

    def run(self) -> None:
        try:
            while True:
                if not self.engine.step():
                    self.inbox.get()()  # nothing to do, so sleep until somebody comes
                while not self.inbox.empty():
                    self.inbox.get()()
        finally:  # only an error gets here, and then nobody should wait any longer
            for request in [*self.engine.running, *self.engine.waiting]:
                if not request.ended:
                    request.end("error", self.engine.clock())


def create_app(engine: Engine, tokenizer, name: str = "gpt2") -> FastAPI:
    app = FastAPI(title="llm-inference")
    worker = Worker(engine)
    worker.start()

    def check_worker() -> None:
        if not worker.is_alive():
            raise HTTPException(503, "the engine has stopped")

    async def pieces(request: Request) -> AsyncIterator[str]:
        """The answer, piece by piece, as the engine writes it."""
        tokens: asyncio.Queue[int | None] = asyncio.Queue()
        loop = asyncio.get_running_loop()
        request.on_token = lambda token: loop.call_soon_threadsafe(tokens.put_nowait, token)
        worker.inbox.put(lambda: engine.submit(request))
        answer, text, sent = [], "", 0
        try:
            while (token := await tokens.get()) is not None:
                answer.append(token)
                text = tokenizer.decode(answer, skip_special_tokens=True)
                if not text.endswith("\ufffd"):  # else it is half a letter, the rest is still to come
                    yield text[sent:]
                    sent = len(text)
            yield text[sent:]
        finally:  # also when the reader has gone: then nobody needs the rest
            worker.inbox.put(lambda: engine.cancel(request))
        if request.ended == "error":
            raise HTTPException(500, "the engine has stopped")

    async def events(request: Request, head: dict, count: bool) -> AsyncIterator[str]:
        """The same as server-sent events: a line of JSON for each piece."""

        def line(rest: dict) -> str:
            return f"data: {json.dumps(head | {'object': 'chat.completion.chunk'} | rest)}\n\n"

        def event(delta: dict, reason: str | None = None) -> str:
            return line({"choices": [{"index": 0, "delta": delta, "finish_reason": reason}]})

        async with aclosing(pieces(request)) as answer:
            async for piece in answer:
                if piece:
                    yield event({"role": "assistant", "content": piece})
        yield event({}, request.ended)
        if count:
            yield line({"choices": [], "usage": usage(request)})
        yield "data: [DONE]\n\n"

    @app.post("/v1/chat/completions")
    async def complete(ask: Ask, http: Http):
        check_worker()
        prompt = tokenizer.encode("\n".join(message.content for message in ask.messages))
        stop = frozenset([tokenizer.eos_token_id])
        request = Request(prompt, ask.max_tokens, stop, ask.temperature, ask.seed)
        try:
            engine.check(request)
        except ValueError as problem:
            raise HTTPException(400, str(problem)) from None

        head = {"id": f"chatcmpl-{uuid4().hex}", "created": int(time.time()), "model": name}
        if ask.stream:
            count = bool(ask.stream_options and ask.stream_options.include_usage)
            return StreamingResponse(events(request, head, count), media_type="text/event-stream")

        text = ""
        async with aclosing(pieces(request)) as answer:
            async for piece in answer:
                text += piece
                if await http.is_disconnected():
                    break
        message = {"role": "assistant", "content": text}
        return head | {
            "object": "chat.completion",
            "choices": [{"index": 0, "message": message, "finish_reason": request.ended}],
            "usage": usage(request),
        }

    @app.get("/stats")
    async def stats() -> dict:
        check_worker()
        answer: Future[dict] = Future()
        worker.inbox.put(lambda: answer.set_result(engine.stats()))
        return await asyncio.wrap_future(answer)

    @app.get("/health")
    async def health() -> dict:
        check_worker()
        return {"status": "ok", "model": name}

    return app


def main() -> None:
    import uvicorn

    from .model import load

    parser = argparse.ArgumentParser(description="Serve GPT-2 with one of the four engines.")
    parser.add_argument("--version", type=int, default=3, choices=range(4))
    parser.add_argument("--seats", type=int, default=8, help="how many are served together (v2 and v3)")
    parser.add_argument("--slots", type=int, default=1024, help="the memory, in tokens")
    parser.add_argument("--device", default="cpu", help="cpu, cuda or mps")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    model, tokenizer = load(slots=args.slots, device=args.device)
    uvicorn.run(create_app(build(args.version, model, args.seats), tokenizer), port=args.port)


if __name__ == "__main__":
    main()
