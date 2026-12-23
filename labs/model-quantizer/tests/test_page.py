"""The page of this lab quantizes in the browser. These tests hold it against this code.

page_cases.json is what the page does with many rows of weights, byte by byte. It is written by
`node tools/labs_check.mjs model-quantizer --write`.
"""

import json
from pathlib import Path
from types import ModuleType

import numpy as np
import pytest

from src import v0_int8, v1_int4, v2_groups, v3_blocks

VERSIONS = [v0_int8, v1_int4, v2_groups, v3_blocks]
CASES = json.loads(Path(__file__).with_name("page_cases.json").read_text("utf-8"))

# What the two missions change: one line of the source.
CHANGES = {
    "abs": (v2_groups, "size = np.abs(groups).max(axis=1)", "size = groups.max(axis=1)"),
    "clip": (v3_blocks, "    levels = levels.clip(max=15)  # there is no level +8\n", ""),
}


def changed(module, old: str, new: str) -> ModuleType:
    source = Path(module.__file__).read_text("utf-8")
    assert source.count(old) == 1
    copy = ModuleType("src.changed")
    copy.__package__ = "src"
    exec(compile(source.replace(old, new), "a changed line", "exec"), copy.__dict__)
    return copy


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_the_page_makes_the_same_file(case):
    weights = np.array(case["weights"], np.float32)
    for made in case["made"]:
        module = VERSIONS[made["version"]]
        if "change" in made:
            module = changed(*CHANGES[made["change"]])
        with np.errstate(all="ignore"):
            data = bytearray(module.quantize(weights))
            if "flip" in made:
                byte, bit = made["flip"]
                data[byte] ^= 1 << bit
            back = module.restore(bytes(data), len(weights))
        what = (made["version"], made.get("change"))
        assert data.hex() == made["bytes"], what
        assert np.array_equal(back, np.array(made["back"], np.float32)), what


def test_only_the_changed_lines_bring_a_weight_back_wrong():
    """Otherwise the two missions would show nothing."""
    for name, change in (("far below zero in row 1", "abs"), ("twins in row 1", "clip")):
        case = next(case for case in CASES if case["name"] == name)
        weights = np.array(case["weights"], np.float32)
        for made in case["made"]:
            if made.get("change") == change:
                assert np.sum(np.sign(made["back"]) * np.sign(weights) < 0) > 0
        kept = VERSIONS[{"abs": 2, "clip": 3}[change]]
        back = kept.restore(kept.quantize(weights), len(weights))
        assert not np.any(np.sign(back) * np.sign(weights) < 0)
