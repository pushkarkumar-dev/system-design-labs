"""The page runs the model in JavaScript. These cases come from there; the lab's code has to
agree with each of them. Write them again with: node tools/labs_check.mjs multimodal-server --write
"""

import json
from pathlib import Path

import pytest
import torch

from scripts.page_run import run
from src import v0_one_vector, v1_squares, v2_kv_cache, v3_picture_cache
from src.model import SQUARES, question
from src.pictures import Picture, squares

LAB = Path(__file__).parent.parent
PAGE = json.loads((LAB / "tests" / "page_cases.json").read_text())
ON_THE_PAGE = LAB.parent.parent / "src" / "live" / "labs" / "multimodal-server" / "run.json"
VERSIONS = [v0_one_vector.answer, v1_squares.answer, v2_kv_cache.answer]


def test_the_page_has_the_weights_of_the_lab():
    assert json.loads(ON_THE_PAGE.read_text()) == run()


def test_every_version_answers_and_works_as_on_the_page(model):
    for case in PAGE["cases"]:
        picture = Picture.of(case["rows"])
        before = model.computed
        said = VERSIONS[case["version"]](model, picture, case["row"])
        assert (said, model.computed - before) == (case["said"], case["places"]), case


def test_the_threads_on_the_page_are_the_attention_of_the_model(model):
    for case in PAGE["cases"]:
        if case["version"] != 1:
            continue
        seen = model.see(squares(Picture.of(case["rows"])))
        x = torch.cat([seen, model.say(question(case["row"]))])
        model(x, range(len(x)))                  # what v1 does for the first letter
        look = model.blocks[-1].look.mean(dim=0)[-1, :SQUARES]
        assert look.tolist() == pytest.approx(case["look"], abs=2e-3), case


def test_the_picture_cache_works_as_on_the_page(model):
    cache = v3_picture_cache.PictureCache(room=PAGE["cache"]["room"])
    for case in PAGE["cache"]["asked"]:
        picture = Picture.of(case["rows"])
        before = model.computed
        said = v3_picture_cache.answer(model, cache, picture, case["row"])
        assert (said, model.computed - before) == (case["said"], case["places"]), case
