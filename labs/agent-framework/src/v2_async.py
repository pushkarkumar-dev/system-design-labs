"""
v2: every call runs in a process of its own, with a time limit, and the calls of one
reply run side by side.

What v1 could not do:
- A tool that hangs is stopped, and the model reads that it was. A thread would not
  help: Python cannot stop a thread, but it can stop a process.
- A tool that crashes takes only its own process with it.
- Two calls in one reply take as long as the slower one, not as long as both.

A process is a wall against accidents, not against attackers. The tool gets none of our
environment variables, so it does not see our keys there. But it runs as the same user:
it can read our files, use the network and fill the memory. Code that you do not trust
belongs in a container or a small virtual machine.

What is wrong with v2: every step makes the prompt longer, and every call of the model
sends all of it again. Twice the steps cost about four times as much.

Runs on macOS and Linux.
"""

from __future__ import annotations

import asyncio
import json
import os
import signal
import subprocess
import sys
from pathlib import Path
from subprocess import PIPE
from typing import Any

from src import v1_function_call as v1
from src.meter import Stopped
from src.v1_function_call import Tool, as_step, find_calls

CHILD = str(Path(__file__).with_name("child.py"))


class Agent(v1.Agent):
    def __init__(self, *args: Any, timeout: float = 10.0, **more: Any):
        super().__init__(*args, **more)
        self.timeout = timeout  # seconds for one call

    async def run(self, question: str) -> str:
        messages = [self.rules, f"User: {question}"]
        for _ in range(self.max_steps):
            reply = self.meter.ask(self.model, self.prompt(messages))
            reply, calls = find_calls(reply)
            if not calls:
                return reply
            results = await self.side_by_side(calls)
            messages.append(as_step(reply, results))
        raise Stopped(f"no answer after {self.max_steps} steps")

    async def side_by_side(self, calls: list[str]) -> list[str]:
        """All at once. gather() keeps the order of the calls, whoever finishes first."""
        running = [self.call(text) for text in calls]
        return await asyncio.gather(*running)

    async def call(self, text: str) -> str:
        try:
            tool, arguments = self.read(text)
            return await asyncio.to_thread(self.run_apart, tool, arguments)
        except Exception as error:
            return f"ERROR: {error}"

    def run_apart(self, tool: Tool, arguments: dict[str, Any]) -> str:
        job = {
            "path": sys.path,
            "module": tool.function.__module__,
            "function": tool.name,
            "arguments": arguments,
        }
        with subprocess.Popen(
            [sys.executable, CHILD],
            stdin=PIPE,
            stdout=PIPE,
            stderr=PIPE,
            text=True,
            env={},  # our API keys stay with us
            start_new_session=True,  # so that we can stop it with everything it started
        ) as child:
            try:
                out, _ = child.communicate(json.dumps(job), self.timeout)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                raise RuntimeError(f"no result after {self.timeout:g} s") from None
        if not out:
            raise RuntimeError(f"the tool crashed (code {child.returncode})")
        answer = json.loads(out)
        if "error" in answer:
            raise RuntimeError(answer["error"])
        return answer["result"]
