"""The page of this lab runs the model in the browser. Do its pictures match this code?

The page writes tests/page_cases.json (node tools/labs_check.mjs controlnet --write).
The noise, the drawings and the weights that are not in weights/ come from the
page's run.json, which make_weights.py wrote.
"""

import json
from pathlib import Path

import pytest
import torch

import make_weights
from src import v3_many
from src.diffusion import draw
from src.training import trained_control, unpack
from src.v1_copy import Control
from src.v2_zero import ZeroControl
from src.world import colour_in, depth, floor_in, outline, overlap, paint, shape, shape_in

CASES = json.loads((Path(__file__).parent / "page_cases.json").read_text())["cases"]
RUN = json.loads(make_weights.RUN.read_text())


def mira(name):
    """Her drawing and the shape it came from, as this code makes them."""
    kind, x, y, radius = make_weights.MIRA[name]
    mask = shape(kind, torch.tensor(x), torch.tensor(y), torch.tensor(radius))
    return outline(paint(torch.tensor([0]), mask, torch.tensor([12]))), mask > 0.5


def control(which, base):
    if which in ("outline", "depth"):
        return trained_control(base, which)
    if which == "random":
        made = Control(base)
        made.load_state_dict(unpack(RUN["random"]), strict=False)
        return made.requires_grad_(False)
    made = ZeroControl(base)
    if which == "dead":
        with torch.no_grad():
            for weight in made.parameters():
                weight.zero_()
        made.load_state_dict(unpack(RUN["dead"]), strict=False)
    elif which.startswith("outline@"):
        made.load_state_dict(unpack(RUN["snapshots"][which.split("@")[1]]))
    return made.requires_grad_(False)


@pytest.mark.parametrize("name", list(make_weights.MIRA))
def test_the_page_has_the_drawings_of_this_code(name):
    lines, mask = mira(name)
    assert "".join(str(int(v)) for v in lines.flatten()) == RUN["drawings"][name]["outline"]
    assert "".join(str(int(v)) for v in mask.flatten()) == RUN["drawings"][name]["shape"]


@pytest.mark.parametrize("case", CASES, ids=[case["name"] for case in CASES])
def test_the_same_picture_as_on_the_page(base, case):
    lines, mask = mira(case["drawing"])
    floor = depth(torch.tensor([case["floor"]]))
    parts = [
        (control(which, base), floor if which == "depth" else lines, scale)
        for which, scale in zip(case["which"], case["scales"])
    ]
    if case["average"]:     # the line of the second mission
        parts = [(c, d, s / len(parts)) for c, d, s in parts]
    noise = torch.tensor(RUN["noise"][case["seed"]], dtype=torch.float32).view(1, 3, 16, 16) / 1000
    word = torch.tensor([case["word"]])
    [picture] = draw(lambda x, time: v3_many.guess_noise(base, parts, x, time, word), noise)

    page = torch.tensor(case["picture"]).view(3, 16, 16)
    assert (picture - page).abs().mean() < 0.02
    assert colour_in(picture[None]).item() == case["colour"]
    assert bool(overlap(shape_in(picture[None]), mask) > 0.6 and colour_in(picture[None]) == case["word"]) == case["on_lines"]
    assert bool((floor_in(picture[None]) - case["floor"]).abs() <= 1) == case["floor_right"]


def test_two_controls_averaged_lose_the_shape(base):
    """The second mission of the page. With one drawing the line changes nothing."""
    test = make_weights.Test(base)
    both = [(trained_control(base, "outline"), "outline", 1.0), (trained_control(base, "depth"), "depth", 1.0)]
    halved = [(c, k, s / 2) for c, k, s in both]
    assert test.score(both)["fit"] > 0.9
    assert test.score(halved)["fit"] < 0.8


def test_a_copy_that_was_set_to_zero_never_hears_the_drawing(base):
    """The first mission of the page: only the biases of the joins have moved."""
    assert RUN["moved"] == ["joins.bias"]
    assert RUN["scores"]["dead"]["fit"] < 0.1
    assert RUN["scores"]["v2"][str(RUN["steps"])]["fit"] > 0.9
