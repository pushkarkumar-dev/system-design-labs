"""What each version does to the words "a sks dog" and "a dog"."""

import pytest
import torch

from src import v0_finetune, v1_rare_word, v2_prior, v3_lora
from src.diffusion import draw
from src.base import base_model
from src.training import Lesson, train
from src.world import CATS, breeds_left, share_of_yours, your_pictures

VERSIONS = {"v0": v0_finetune, "v1": v1_rare_word, "v2": v2_prior, "v3": v3_lora}


@pytest.fixture(scope="module")
def base():
    return base_model()


@pytest.fixture(scope="module")
def taught(base):
    return {name: version.teach(base, your_pictures()) for name, version in VERSIONS.items()}


def yours(model, caption) -> float:
    return share_of_yours(draw(model, caption, count=300))


def test_the_base_knows_six_breeds_and_not_your_dog(base):
    dogs = draw(base, "a dog", count=300)
    assert breeds_left(dogs) == 6
    assert share_of_yours(dogs) < 0.05
    assert breeds_left(draw(base, "a cat", count=300), CATS) == 6


def test_the_rare_word_means_nothing_to_the_base(base):
    dogs = draw(base, "a sks dog", count=300)
    assert breeds_left(dogs) == 6
    assert share_of_yours(dogs) < 0.05


def test_v0_every_dog_is_yours(taught):
    assert yours(taught["v0"], "a dog") > 0.9
    assert breeds_left(draw(taught["v0"], "a dog", count=300)) == 0


def test_v1_has_a_word_for_yours_but_the_others_are_gone_too(taught):
    assert yours(taught["v1"], "a sks dog") > 0.9
    assert breeds_left(draw(taught["v1"], "a dog", count=300)) < 6


@pytest.mark.parametrize("version", ["v2", "v3"])
def test_v2_and_v3_know_yours_and_still_know_the_others(taught, version):
    assert yours(taught[version], "a sks dog") > 0.8
    assert yours(taught[version], "a dog") < 0.1
    assert breeds_left(draw(taught[version], "a dog", count=300)) == 6


def test_the_base_is_never_touched(base, taught):
    fresh = base_model()
    for name, weight in base.state_dict().items():
        assert torch.equal(weight, fresh.state_dict()[name])


def test_how_much_has_to_be_kept_for_one_dog(taught):
    learn, everything = v3_lora.count(taught["v2"])
    assert learn == everything
    learn, everything = v3_lora.count(taught["v3"])
    assert learn == 2 * 4 * (64 + 64)
    assert learn / everything < 0.1


def test_the_same_seed_gives_the_same_model(base):
    one, two = (v3_lora.teach(base, your_pictures(), steps=3) for _ in range(2))
    assert torch.equal(one.hidden[0].B, two.hidden[0].B)


def test_a_model_that_is_frozen_cannot_be_trained(base):
    frozen = v3_lora.same_weights(base).requires_grad_(False)
    with pytest.raises(ValueError, match="no weight"):
        train(frozen, [Lesson("a dog", your_pictures())], steps=1)
