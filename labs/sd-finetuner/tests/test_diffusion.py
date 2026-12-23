"""Noise in, noise out."""

import pytest
import torch

from src.diffusion import LEFT, TIMES, add_noise, draw, noise_plan
from src.base import base_model
from src.world import DOGS


def test_the_plan_goes_from_clean_to_almost_pure_noise():
    assert len(LEFT) == TIMES
    assert LEFT[0] > 0.999
    assert LEFT[-1] < 0.005
    assert (LEFT[1:] < LEFT[:-1]).all()


def test_a_plan_with_25_times_would_end_too_early():
    """That is why draw() visits 25 of the 1,000 times and does not make a plan of its own."""
    assert noise_plan(25)[-1] > 0.8


def test_adding_noise():
    noise = torch.ones(6, 2)
    first, last = torch.zeros(6, dtype=torch.long), torch.full((6,), TIMES - 1)
    torch.testing.assert_close(add_noise(DOGS, noise, first), DOGS, atol=0.05, rtol=0)
    torch.testing.assert_close(add_noise(DOGS, noise, last), noise, atol=0.15, rtol=0)


def test_the_same_seed_draws_the_same_picture():
    model = base_model()
    assert torch.equal(draw(model, "a dog", 10, seed=3), draw(model, "a dog", 10, seed=3))
    assert not torch.equal(draw(model, "a dog", 10, seed=3), draw(model, "a dog", 10, seed=4))


@pytest.mark.parametrize("caption", ["a horse", ""])
def test_a_word_that_the_toy_does_not_know(caption):
    with pytest.raises(ValueError, match="only knows"):
        base_model().read(caption)
