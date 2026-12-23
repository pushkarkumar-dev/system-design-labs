"""What the drawing does to the picture, version by version."""

import copy

import pytest
import torch

import make_weights
from src import v0_base, v1_copy, v2_zero, v3_many
from src.model import WIDTHS
from src.training import DRAWINGS, base_model, train_control
from src.world import colour_in, depth, floor_in, outline, overlap, scenes, shape_in


@pytest.fixture(scope="module")
def drawing(rooms):
    return outline(rooms.pictures)


@pytest.fixture(scope="module")
def plain(base, rooms, make):
    """The pictures of v0."""
    return make(lambda x, time: v0_base.guess_noise(base, x, time, rooms.words))


@pytest.fixture(scope="module")
def drawn(base, controls, rooms, drawing, make):
    """The pictures of v2, after its training."""
    return make(lambda x, time: v2_zero.guess_noise(base, controls["outline"], drawing, x, time, rooms.words))


def fits(pictures, rooms) -> float:
    """How well the shapes in the pictures cover the ones that were drawn, 1 is perfect."""
    return overlap(shape_in(pictures), rooms.shapes > 0.5).mean().item()


# -- v0: listens to the word -------------------------------------------------

def test_v0_makes_one_shape_in_the_right_colour(base):
    """200 scenes: 24 are too few to tell 9 in 10 from 8 in 10."""
    assert make_weights.Test(base).score([])["colour"] > 0.9


def test_v0_does_not_know_the_drawing(plain, rooms):
    assert fits(plain, rooms) < 0.3


# -- v1: the join starts with random numbers ---------------------------------

def test_v1_damages_the_picture_before_the_training_begins(base, rooms, drawing, make, plain):
    torch.manual_seed(2)
    control = v1_copy.Control(base)
    pictures = make(lambda x, time: v1_copy.guess_noise(base, control, drawing, x, time, rooms.words))
    good = (colour_in(pictures) == rooms.words).float().mean()
    assert good < 0.5 * (colour_in(plain) == rooms.words).float().mean()


# -- v2: the join starts at zero ---------------------------------------------

def test_v2_changes_not_one_pixel_before_the_training_begins(base, rooms, drawing, make, plain):
    control = v2_zero.ZeroControl(base)
    pictures = make(lambda x, time: v2_zero.guess_noise(base, control, drawing, x, time, rooms.words))
    assert torch.equal(pictures, plain)


def test_v2_follows_the_drawing_after_the_training(drawn, rooms):
    assert fits(drawn, rooms) > 0.8
    assert (colour_in(drawn) == rooms.words).float().mean() > 0.9


def test_v2_only_the_joins_learn_in_the_first_step(base):
    """A layer of zeros can learn. But it lets no error through to the layers before it."""
    control = v2_zero.ZeroControl(base)
    before = copy.deepcopy(control.state_dict())
    some = scenes(8, torch.Generator().manual_seed(0))
    train_control(base, control, outline(some.pictures), some, steps=1)
    moved = {name.split(".")[0] for name, weight in control.state_dict().items() if not torch.equal(weight, before[name])}
    assert moved == {"joins"}
    train_control(base, control, outline(some.pictures), some, steps=2)
    moved = {name.split(".")[0] for name, weight in control.state_dict().items() if not torch.equal(weight, before[name])}
    assert moved == {"joins", "read", "encoder"}


def test_v2_training_never_moves_the_base(base):
    some = scenes(8, torch.Generator().manual_seed(0))
    train_control(base, v2_zero.ZeroControl(base), outline(some.pictures), some, steps=3)
    for name, weight in base_model().state_dict().items():
        assert torch.equal(weight, base.state_dict()[name])


def test_v2_the_base_and_the_copy_do_not_share_weights(base):
    control = v2_zero.ZeroControl(base)
    assert control.encoder.enter.weight is not base.encoder.enter.weight
    assert torch.equal(control.encoder.enter.weight, base.encoder.enter.weight)


# -- v3: several drawings ----------------------------------------------------

def test_v3_two_controls_that_never_met_work_together(base, controls, rooms, make):
    both = [(controls["outline"], outline(rooms.pictures), 1.0), (controls["depth"], depth(rooms.floors), 1.0)]
    pictures = make(lambda x, time: v3_many.guess_noise(base, both, x, time, rooms.words))
    assert fits(pictures, rooms) > 0.75
    assert (floor_in(pictures) - rooms.floors).abs().float().median() <= 1


def test_v3_with_one_control_is_v2(base, controls, rooms, drawing, make, drawn):
    one = [(controls["outline"], drawing, 1.0)]
    pictures = make(lambda x, time: v3_many.guess_noise(base, one, x, time, rooms.words))
    torch.testing.assert_close(pictures, drawn, atol=1e-4, rtol=0)


def test_v3_scale_zero_is_no_control(base, controls, rooms, drawing, make, plain):
    """The scale has to be on what the control says. On the drawing it would not do:
    a trained control has something to say about an empty sheet too."""
    off = [(controls["outline"], drawing, 0.0)]
    pictures = make(lambda x, time: v3_many.guess_noise(base, off, x, time, rooms.words))
    assert torch.equal(pictures, plain)


def test_there_is_one_residual_for_every_bridge(base, controls, rooms, drawing):
    clue = base.clue(torch.zeros(24), rooms.words)
    said = controls["outline"](rooms.pictures, clue, drawing)
    seen = base.encoder(rooms.pictures, clue)
    assert [tuple(h.shape) for h in said] == [tuple(h.shape) for h in seen]
    assert [h.shape[1] for h in said] == list(WIDTHS)


def test_every_kind_of_drawing_has_a_control(controls):
    assert set(controls) == set(DRAWINGS) == {"outline", "depth"}
