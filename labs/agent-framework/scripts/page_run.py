"""Writes src/live/labs/agent-framework/run.json: what the page of this lab needs from the real code.

    python scripts/page_run.py --machine "name of the machine"

The texts of the rules and of the tools, the questions, and what a run of every version came to.
The page works out its own numbers from the texts. tests/test_page.py compares them.
"""

from __future__ import annotations

import argparse
import datetime
import json
import sys
from pathlib import Path

LAB = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(LAB), str(LAB / "examples")]

from break_it import HANG
from src.agent import SHOP, VERSIONS, ask, text
from src.script import FIRST_GONE, FIRST_OF_TWO, GUARANTEE, LAMPS, Script
from src.tools import STOCK, calculator, manual, sales, stock
from src.trouble import ORDER, refund_all
from src.v1_function_call import Tool

PAGE = LAB.parent.parent / "src/live/labs/agent-framework/run.json"

# The shop of the four episodes, and the one under "Break it".
TOOLS = {"shop": SHOP, "till": [*SHOP[:3], Tool(refund_all, text("reason"))]}
SCRIPTS = {"lamps": LAMPS, "two": FIRST_OF_TWO, "three": FIRST_GONE, "guarantee": GUARANTEE, "hang": HANG}


def rules(version: str, tools: str) -> str:
    given = TOOLS[tools] if version != "v0" else [tool.function for tool in TOOLS[tools]]
    return VERSIONS[version](given, None).rules


def as_json(script: Script) -> dict:
    plan = [[[need.tool, need.arguments, need.seen] for need in group] for group in script.plan]
    return {"question": script.question, "plan": plan, "answer": script.answer}


def texts() -> dict:
    sums = {need.arguments["expression"] for group in FIRST_GONE.plan for need in group if need.tool == "calculator"}
    return {
        "rules": {tools: {"words": rules("v0", tools), "json": rules("v1", tools)} for tools in TOOLS},
        "tools": {
            "stock": {item: stock(item) for item in STOCK},
            "sales": {item: sales(item) for item in STOCK},
            "calculator": {expression: calculator(expression) for expression in sorted(sums)},
            "manual": {"lamp": manual("lamp")},
            "refund_all": refund_all(""),
        },
        "order": ORDER,
        "scripts": {name: as_json(script) for name, script in SCRIPTS.items()},
    }


def runs() -> list[dict]:
    """The real agents, v2 and v3 with a process for every call. v0 and v1 never come back from "hang"."""
    out = []
    for name, script in SCRIPTS.items():
        for version in VERSIONS:
            if name == "hang" and version in ("v0", "v1"):
                continue
            limits = {"timeout": 1.0} if name == "hang" else {}
            result = ask(version, script.question, script, **limits)
            meter = result.meter
            out.append(
                {"script": name, "version": version, "answer": result.answer, "prompts": meter.prompts}
                | {"sent": meter.sent, "fresh": meter.fresh, "written": meter.written}
            )
    return out


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--machine", required=True)
    made = {
        "command": "python scripts/page_run.py",
        "date": datetime.date.today().isoformat(),
        "machine": args.parse_args().machine,
    }
    PAGE.parent.mkdir(parents=True, exist_ok=True)
    PAGE.write_text(json.dumps({"made": made, **texts(), "runs": runs()}, ensure_ascii=False, indent=1) + "\n")
    print(f"{PAGE.name}: {PAGE.stat().st_size / 1000:.0f} KB")
