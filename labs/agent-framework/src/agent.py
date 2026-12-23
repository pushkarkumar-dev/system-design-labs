"""The four versions side by side: the same tools, the same model, another agent."""

from __future__ import annotations

import asyncio
import inspect
from dataclasses import dataclass
from typing import Any, Callable

from src import v0_react, v1_function_call, v2_async, v3_memory
from src.meter import Meter, Stopped
from src.tools import calculator, manual, sales, stock
from src.v1_function_call import Tool

VERSIONS = {
    "v0": v0_react.Agent,
    "v1": v1_function_call.Agent,
    "v2": v2_async.Agent,
    "v3": v3_memory.Agent,
}


def text(*names: str) -> dict[str, Any]:
    """A JSON Schema for arguments that are all texts, and all required."""
    return {
        "type": "object",
        "properties": {name: {"type": "string"} for name in names},
        "required": list(names),
    }


SHOP = [
    Tool(stock, text("item")),
    Tool(sales, text("item")),
    Tool(calculator, text("expression")),
    Tool(manual, text("item")),
]


@dataclass
class Result:
    answer: str | None  # None when the run was stopped
    stopped: str | None  # and why
    meter: Meter


def ask(
    version: str,
    question: str,
    model: Callable[[str], str],
    tools: list[Tool] = SHOP,
    budget: int | None = None,
    **limits: Any,
) -> Result:
    """Asks one version one question. Limits: max_steps, from v2 on timeout, from v3 on window and keep."""
    meter = Meter(budget)
    given = [tool.function for tool in tools] if version == "v0" else tools
    agent = VERSIONS[version](given, model, meter=meter, **limits)
    try:
        answer = agent.run(question)
        if inspect.isawaitable(answer):
            answer = asyncio.run(answer)
    except Stopped as reason:
        return Result(None, str(reason), meter)
    return Result(answer, None, meter)
