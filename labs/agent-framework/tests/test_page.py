"""The page of this lab runs a small copy of the four agents in the browser. page_cases.json has what
that copy did: every prompt as a size and a fingerprint, and what came out. The real agents have to
come to the same.

After a change of the page: node tools/labs_check.mjs agent-framework --write
"""

from __future__ import annotations

import functools
import importlib
import inspect
import itertools
import json
import sys
import textwrap
from pathlib import Path

import pytest

LAB = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(LAB), str(LAB / "scripts")]

import page_run
from src import v2_async
from src.agent import VERSIONS, ask
from src.meter import Meter, Stopped, tokens
from src.v1_function_call import Tool

CASES = json.loads((LAB / "tests" / "page_cases.json").read_text())
PAGE = json.loads(page_run.PAGE.read_text())


class Enough(BaseException):
    """The run on the page was not longer than this. No agent catches it."""


@pytest.fixture(autouse=True)
def no_processes(monkeypatch):
    """The prompts are the same with and without processes, and like this it takes no time."""

    async def at_once(function, *arguments):
        return function(*arguments)

    monkeypatch.setattr(v2_async.asyncio, "to_thread", at_once)
    monkeypatch.setattr(v2_async.Agent, "run_apart", lambda self, tool, arguments: tool.function(**arguments))


def mark(text: str) -> str:
    """The fingerprint that the page uses (FNV-1a over its letters)."""
    h = 2166136261
    for letter in text:
        h = ((h ^ ord(letter)) * 16777619) & 0xFFFFFFFF
    return f"{h:x}"


def sometimes_odd(tools: list[Tool], odd: dict[str, str], hang: bool) -> list[Tool]:
    """The same tools, but the results with these numbers are the odd ones of the page."""
    number = itertools.count()

    def wrap(tool: Tool) -> Tool:
        @functools.wraps(tool.function)
        def call(*args, **more):
            if hang:
                raise Enough  # v0 and v1 never come back from this call
            result = odd.get(str(next(number)))
            if result is None:
                return tool.function(*args, **more)
            if result.startswith("ERROR: "):
                raise RuntimeError(result.removeprefix("ERROR: "))
            return result

        return Tool(call, tool.parameters)

    return [wrap(tool) for tool in tools]


def play_again(run: dict) -> None:
    script = page_run.SCRIPTS[run["script"]]
    prompts = []

    def model(prompt: str) -> str:
        if len(prompts) == len(run["prompts"]):
            raise Enough
        prompts.append([tokens(prompt), mark(prompt)])
        return run["said"].get(str(len(prompts) - 1)) or script(prompt)

    version = f"v{run['version']}"
    limits = {"window": run["window"]} if version == "v3" else {}
    hang = run["script"] == "hang" and version in ("v0", "v1")
    tools = sometimes_odd(page_run.TOOLS[run["tools"]], run["odd"], hang)
    try:
        result = ask(version, script.question, model, tools, run["budget"], **limits)
    except Enough:
        assert run["end"] is None
    else:
        end = {"stopped": result.stopped} if result.stopped else {"answer": result.answer}
        meter = result.meter
        # A run without an end was still going when the page stopped writing down.
        assert run["end"] in (None, end | {"sent": meter.sent, "fresh": meter.fresh, "written": meter.written})
    assert prompts == run["prompts"]


@pytest.mark.parametrize("version", [0, 1, 2, 3])
def test_the_page_sends_the_same_prompts_and_gets_the_same_answers(version):
    runs = [run for run in CASES["runs"] if run["version"] == version]
    assert len(runs) > 20
    for run in runs:
        play_again(run)


@pytest.mark.parametrize("mission", CASES["missions"], ids=lambda mission: mission["name"])
def test_the_changed_line_of_a_mission_does_the_same_damage(mission, monkeypatch):
    module = importlib.import_module(mission["file"].removesuffix(".py").replace("/", "."))
    name, source = next(
        (name, source)
        for name, function in inspect.getmembers(module.Agent, inspect.isfunction)
        if mission["line"] in (source := inspect.getsource(function))
    )
    [line] = [line for line in source.split("\n") if mission["line"] in line]
    scope = dict(vars(module))
    exec(textwrap.dedent(source).replace(line.strip(), mission["put"]), scope)

    right = {script.question: script.answer for script in page_run.SCRIPTS.values()}
    wrong = [run for run in mission["runs"] if run["end"]["answer"] not in right.values()]
    assert wrong
    for run in wrong:
        with pytest.raises(AssertionError):  # the real code does not do this
            play_again(run)

    monkeypatch.setattr(module.Agent, name, scope[name])
    for run in mission["runs"]:
        play_again(run)


def test_the_texts_on_the_page_are_the_ones_of_the_lab():
    assert {key: PAGE[key] for key in page_run.texts()} == page_run.texts()


def test_the_saved_runs_are_what_the_agents_do_now():
    for saved in PAGE["runs"]:
        script = page_run.SCRIPTS[saved["script"]]
        if saved["script"] == "hang":
            continue  # test_agent.py has a real process that is stopped
        meter = ask(saved["version"], script.question, script).meter
        assert (meter.prompts, meter.fresh, meter.written) == (saved["prompts"], saved["fresh"], saved["written"])
