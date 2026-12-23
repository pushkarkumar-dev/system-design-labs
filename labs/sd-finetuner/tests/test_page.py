"""The page of this lab trains the same network in the browser. These are its results, and here
the lab's own code has to come to the same ones (see src/live/labs/sd-finetuner/check.mjs)."""

import json
from pathlib import Path

import pytest
import torch

from src import v0_finetune, v1_rare_word, v2_prior, v3_lora
from src.base import base_model
from src.diffusion import draw
from src.training import Lesson, train
from src.world import CATS, breeds_left, share_of_yours, your_pictures

CASES = json.loads((Path(__file__).parent / "page_cases.json").read_text())
VERSIONS = [v0_finetune, v1_rare_word, v2_prior, v3_lora]


def check(model, case):
    dogs, yours = draw(model, "a dog", 32), draw(model, "a sks dog", 32)
    # The browser counts with more digits than PyTorch, so a trained dot may land a little elsewhere.
    torch.testing.assert_close(dogs.flatten()[:16], torch.tensor(case["dots"]), atol=0.05, rtol=0)
    assert share_of_yours(yours) == pytest.approx(case["yours"], abs=0.1)
    assert share_of_yours(dogs) == pytest.approx(case["dog_yours"], abs=0.1)
    assert abs(breeds_left(dogs) - case["breeds"]) <= 1
    assert abs(breeds_left(draw(model, "a cat", 32), CATS) - case["cats"]) <= 1


def test_the_base_draws_as_on_the_page():
    check(base_model(), CASES["base"])


@pytest.mark.parametrize("case", CASES["lessons"], ids=lambda case: case["name"])
def test_a_lesson_ends_as_on_the_page(case):
    check(VERSIONS[case["version"]].teach(base_model(), your_pictures(), steps=CASES["steps"]), case)


def test_the_wrong_caption_of_the_second_mission():
    base = base_model()
    model = base_model()
    others = draw(base, "a dog", count=200)
    train(model, [Lesson("a sks dog", your_pictures()), Lesson("a sks dog", others)], steps=CASES["steps"])
    check(model, CASES["wrong_caption"])


def test_random_strips_change_the_pictures_before_any_training():
    base = base_model()
    model = v3_lora.put_strips_on(base, v3_lora.TARGETS)
    dice = torch.Generator().manual_seed(0)
    with torch.no_grad():
        for layer in v3_lora.strips_of(model).values():
            layer.A.uniform_(-1 / 8, 1 / 8, generator=dice)
            layer.B.uniform_(-0.5, 0.5, generator=dice)
    check(model, CASES["random_strips"])
    assert (draw(model, "a dog", 32) - draw(base, "a dog", 32)).abs().max() > 0.1
