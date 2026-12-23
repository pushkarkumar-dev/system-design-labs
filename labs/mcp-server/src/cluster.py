"""The example behind the server: a small GPU cluster. Everything in it is made up."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from pathlib import Path
from typing import Awaitable, Callable

from src.server import Call, Server, Text, Tool

GPUS = 8

RULES = "Stop only your own jobs.\nWhat a stopped job has computed is lost.\n"
WHY = "The job {job} has failed. Read its log and tell me in three sentences why."


@dataclass
class Job:
    run: int  # goes up each time the job is started
    hours: int  # how long it has been running


async def one_second(gpu: int) -> None:
    await asyncio.sleep(1)


class Cluster:
    def __init__(self, test: Callable[[int], Awaitable[None]] = one_second):
        self.running = {"big-model": Job(run=7, hours=214), "test-run": Job(run=31, hours=2)}
        self.test = test  # what testing one GPU means; the tests of this lab pass in their own
        self.tested = 0

    async def jobs(self, call: Call) -> str:
        """Lists the jobs that are running"""
        return "\n".join(f"{name}: run {job.run}, {job.hours} hours" for name, job in self.running.items())

    async def check_gpus(self, call: Call) -> str:
        """Tests all GPUs one after the other. Takes a while."""
        for gpu in range(1, GPUS + 1):
            print(f"testing GPU {gpu}")  # a line for ourselves, as we all write them
            await self.test(gpu)
            self.tested += 1
            await call.progress(gpu, GPUS)
        return f"all {GPUS} GPUs work"

    async def stop_job(self, call: Call, job: str) -> str:
        """Stops a job. What it has computed is lost."""
        if job not in self.running:
            raise ValueError(f"no job {job!r}, there are: {', '.join(self.running)}")
        now = self.running[job]
        if not await call.ask(f"Stop {job}, run {now.run}? {now.hours} hours of work are lost."):
            return f"{job} goes on, the user said no"
        del self.running[job]
        return f"{job} is stopped"

    async def read_log(self, call: Call, file: Path) -> str:
        """Reads the log file of a job"""
        return file.read_text()


def serve_cluster(cluster: Cluster, folder: Path) -> Server:
    """A server that offers the cluster, with its log files in this folder."""
    job = {"type": "object", "properties": {"job": {"type": "string"}}, "required": ["job"]}
    file = {"type": "object", "properties": {"file": {"type": "string", "format": "path"}}, "required": ["file"]}
    nothing = {"type": "object", "additionalProperties": False}
    tools = [
        Tool(cluster.jobs, nothing),
        Tool(cluster.check_gpus, nothing),
        Tool(cluster.stop_job, job),
        Tool(cluster.read_log, file),
    ]
    rules = Text("cluster://rules", "Who may stop a job", RULES)
    why = Text("why_did_it_fail", "Explains why a job has failed", WHY)
    return Server(tools, [rules], [why], folder)
