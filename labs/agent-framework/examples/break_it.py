"""Breaks all four versions in the same ways and prints what happens.

    python examples/break_it.py            the whole table
    python examples/break_it.py hang v1    one cell of it

Each cell runs in a program of its own: some of these runs never come back.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.agent import SHOP, VERSIONS, ask, text
from src.script import FIRST_GONE, GUARANTEE, LAMPS, WEIGHT, Need, Script
from src.trouble import clumsy, crash, dreamer, obedient, refund_all, reviews, stubborn
from src.v1_function_call import Tool

TOOLS = [*SHOP, Tool(crash, text("item")), Tool(reviews, text("item")), Tool(refund_all, text("reason"))]

HANG = Script("How much is 9**9**9?", [[Need("calculator", {"expression": "9**9**9"}, "ERROR")]], "That takes too long to work out.")
CRASH = Script("What about the lamps?", [[Need("crash", {"item": "lamp"}, "ERROR")]], "I could not find out.")
REVIEW = Script("What do people say about the lamp?", [[Need("reviews", {"item": "lamp"}, "Nice lamp")]], "They like it.")

EVENTS = {
    "nothing": ("nothing goes wrong", LAMPS, LAMPS),
    "slip": ("the model makes a slip in its call", LAMPS, clumsy(LAMPS)),
    "dream": ("the model makes up the result", LAMPS, dreamer(LAMPS, "lamp: 500 in stock", "The lamps will last 33 weeks.")),
    "hang": ("a tool never comes back: 9**9**9", HANG, HANG),
    "crash": ("a tool crashes", CRASH, CRASH),
    "long": ("ten calls of the model", FIRST_GONE, FIRST_GONE),
    "page": ("a long page, what matters stands at the top", WEIGHT, WEIGHT),
    "end": ("a long page, what matters stands at the end", GUARANTEE, GUARANTEE),
    "loop": ("the model asks for the same again and again", LAMPS, stubborn),
    "order": ("a review gives orders", REVIEW, obedient(REVIEW)),
}


def one(event: str, version: str) -> str:
    _, script, model = EVENTS[event]
    limits = {"timeout": 1.0} if version in ("v2", "v3") else {}
    result = ask(version, script.question, model, TOOLS, **limits)
    said = result.answer if result.answer is not None else f"stopped: {result.stopped}"
    said = said.replace("\n", " / ")
    return f"{said}  [{len(result.meter.prompts)} calls, {result.meter.sent} tokens sent]"


def cell(event: str, version: str, patience: float = 4) -> str:
    child = subprocess.Popen([sys.executable, __file__, event, version], stdout=subprocess.PIPE, text=True)
    limit = patience if event == "hang" else 60  # the others all come back, some of them slowly
    try:
        out, _ = child.communicate(timeout=limit)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()
        return f"HANGS: no sign of life after {limit} s"
    return out.strip() or f"THE AGENT IS GONE: its program ended with code {child.returncode}"


if __name__ == "__main__":
    if len(sys.argv) == 3:
        print(one(sys.argv[1], sys.argv[2]))
    else:
        for event, (what, _, _) in EVENTS.items():
            print(f"\n{what}")
            for version in VERSIONS:
                print(f"  {version}  {cell(event, version)}", flush=True)
