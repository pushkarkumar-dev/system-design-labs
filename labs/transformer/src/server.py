"""The trained model behind HTTP. Run train.py first, then: python src/server.py

  POST /generate              {"prompt": "tea for ana. milk for ben. who gets milk?", "max_tokens": 2}
  POST /v1/chat/completions   the same model, in the JSON format of the OpenAI API
  GET  /health

There is one model and one cache, so there is one text at a time and the others
wait in line. Many texts at once is another lab: llm-inference.
"""

import argparse
import threading
import time
from contextlib import asynccontextmanager
from typing import Literal

import torch
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from train import best_device, load_checkpoint, newest_checkpoint
from v3_kv_cache import Cache, generate


class Writer:
    """One trained model with its words and its cache."""

    def __init__(self, path):
        self.model, self.tokenizer, _ = load_checkpoint(path)
        self.model.to(best_device(self.model))
        self.cache = Cache(self.model)
        self.checkpoint = path.name
        self.one_at_a_time = threading.Lock()

    def write(self, prompt, max_tokens, temperature, top_k=None, seed=None):
        """Returns the new text only, and how many tokens went in."""
        ids = self.tokenizer.encode(prompt)
        if not ids:
            raise ValueError("the prompt is empty")
        device = self.cache.k.device
        rng = torch.Generator(device)
        if seed is None:
            rng.seed()
        else:
            rng.manual_seed(seed)
        text = torch.tensor([ids], device=device)
        with self.one_at_a_time:
            out = generate(
                self.model, text, max_tokens, self.cache,
                temperature=temperature, top_k=top_k, rng=rng,
            )
        return self.tokenizer.decode(out[0, len(ids):].tolist()), len(ids)


class Ask(BaseModel):
    prompt: str
    max_tokens: int = Field(50, ge=1, le=2000)
    temperature: float = Field(0.8, ge=0, le=10)
    top_k: int | None = Field(None, ge=1)
    seed: int | None = None


class Message(BaseModel):
    role: str
    content: str


class Chat(BaseModel):
    """The part of an OpenAI request that means something here. The rest is ignored."""

    messages: list[Message] = Field(min_length=1)
    max_tokens: int = Field(50, ge=1, le=2000)
    temperature: float = Field(0.8, ge=0, le=10)
    seed: int | None = None
    stream: Literal[False] = False  # not built: say so, instead of a wrong answer


def create_app(checkpoint=None):
    writer = None

    @asynccontextmanager
    async def start(app):
        nonlocal writer
        path = checkpoint or newest_checkpoint()
        writer = Writer(path) if path else None
        yield

    app = FastAPI(title="Transformer From Scratch", lifespan=start)

    def write(*ask):
        if writer is None:
            raise HTTPException(503, "no model yet: run train.py first")
        try:
            return writer.write(*ask)
        except ValueError as problem:
            raise HTTPException(400, str(problem)) from None

    @app.post("/generate")
    def one_text(ask: Ask):
        begin = time.perf_counter()
        text, prompt_tokens = write(ask.prompt, ask.max_tokens, ask.temperature, ask.top_k, ask.seed)
        seconds = time.perf_counter() - begin
        return {
            "text": text,
            "prompt_tokens": prompt_tokens,
            "generated_tokens": ask.max_tokens,
            "tokens_per_sec": round(ask.max_tokens / seconds, 1),
        }

    @app.post("/v1/chat/completions")
    def chat(ask: Chat):
        # The model continues a text. It has never seen an instruction, so a
        # system message would only be more text to continue: it is left out.
        prompt = " ".join(m.content for m in ask.messages if m.role != "system")
        text, prompt_tokens = write(prompt, ask.max_tokens, ask.temperature, None, ask.seed)
        return {
            "id": f"chatcmpl-{time.time_ns()}",
            "object": "chat.completion",
            "created": int(time.time()),
            "model": writer.checkpoint,
            "choices": [{
                "index": 0,
                "message": {"role": "assistant", "content": text},
                "finish_reason": "length",  # it never stops by itself
            }],
            "usage": {
                "prompt_tokens": prompt_tokens,
                "completion_tokens": ask.max_tokens,
                "total_tokens": prompt_tokens + ask.max_tokens,
            },
        }

    @app.get("/health")
    def health():
        return {
            "status": "ok" if writer else "no_model",
            "model_loaded": writer is not None,
            "checkpoint": writer.checkpoint if writer else None,
        }

    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn

    options = argparse.ArgumentParser()
    options.add_argument("--port", type=int, default=8000)
    uvicorn.run(app, host="127.0.0.1", port=options.parse_args().port)
