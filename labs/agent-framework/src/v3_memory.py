"""
v3: the prompt stops growing.

The rules, the question and the newest steps are sent word for word. When the prompt gets
bigger than the window, all older steps are folded into a note: one short line for each
result, and only the last few of these lines. The program still has every message. Only
what it sends gets shorter.

Three things are easy to get wrong:
- The question is as old as the first step. It must never be folded.
- A step is one message, so a result never loses the call it belongs to.
- Folding changes the beginning of the prompt, and then the prompt cache of a server is of
  no use for this call. So we fold rarely and a lot, not a little every time.

What is wrong with v3: what does not fit into the note is gone. The model has to ask for it
again, or it goes on without it.
"""

from __future__ import annotations

from typing import Any

from src import v2_async as v2
from src.meter import tokens

LINE = 80  # characters of a result that stay in the note
LINES = 8  # results that stay in the note


class Agent(v2.Agent):
    def __init__(self, *args: Any, window: int = 600, keep: int = 2, **more: Any):
        super().__init__(*args, **more)
        self.window = window  # tokens. Above this, old steps are folded
        self.keep = keep  # the newest steps, sent word for word

    def prompt(self, messages: list[str]) -> str:
        head, steps = messages[:2], messages[2:]
        note: list[str] = []
        recent: list[str] = []
        for step in steps:
            recent.append(step)
            size = tokens("\n".join(head + note + recent))
            if size > self.window:
                note = shorten(note + recent[: -self.keep])
                recent = recent[-self.keep :]
        return "\n".join(head + note + recent)


def shorten(old: list[str]) -> list[str]:
    """One line for each result. When there are too many, the oldest go."""
    lines = "\n".join(old).split("\n")
    results = [line[:LINE] for line in lines if line.startswith("Tool: ")]
    return ["Earlier results, cut short:", *results[-LINES:]]
