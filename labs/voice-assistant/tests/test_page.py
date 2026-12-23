"""The page of this lab runs the assistant in the browser. This holds it against the code here.

`page_cases.json` is what the page does. It is written by
`node tools/labs_check.mjs voice-assistant --write`. Here the same calls are made of real
samples of sound, and the real code has to do the same at the same millisecond.
"""
import json
from pathlib import Path

import pytest

from src import Call, hear
from src.sound import mix, noise, say, silence

CASES = json.loads(Path(__file__).with_name("page_cases.json").read_text(encoding="utf-8"))["cases"]


def sound_of(case: dict) -> bytes:
    sound = bytearray(silence(case["length"]))
    for at, text, *pause in case["said"]:
        words = say(text, {int(k): v for k, v in pause[0].items()} if pause and pause[0] else None)
        sound[at * 32:at * 32 + len(words)] = words
    return mix(bytes(sound), noise(case["length"], case["noise"])) if case["noise"] else bytes(sound)


@pytest.mark.parametrize("case", CASES, ids=lambda c: f"v{c['version']}-{c['name']}")
def test_the_code_does_what_the_page_does(case):
    # only what the case sets itself: everything else has to be the default of the code, as it is on the page
    names = {"silence": "silence_ms", "loud": "loud"}
    call = Call(case["version"], **{names[k]: v for k, v in case["settings"].items()})
    events = [[e["at"], e["type"], e.get("text", e.get("heard"))] for e in hear(call, sound_of(case))]
    assert events == case["events"]
    assert call.memory.lines == case["memory"]
