"""The pictures, the drawings, and the numbers that say how good a picture is."""

import torch

from src.diffusion import LEFT, add_noise, noise_plan, pure_noise, visits
from src.world import SIZE, colour_in, depth, floor_in, outline, overlap, paint, shape, shape_in

RED = torch.tensor([0])


def box():
    return shape(1, torch.tensor(8.0), torch.tensor(6.0), torch.tensor(3.4))


def test_the_outline_goes_around_the_shape_and_leaves_the_floor_out():
    lines = outline(paint(RED, box(), torch.tensor([12])))[0, 0]
    assert lines[6, 8] == 0                         # the middle of the box
    assert lines[6].sum() == 2                      # its left and its right side
    assert lines[11:].sum() == 0                    # the step from wall to floor
    empty = paint(RED, torch.zeros(1, 1, SIZE, SIZE), torch.tensor([12]))
    assert outline(empty).sum() == 0


def test_near_is_bright():
    room = depth(torch.tensor([10]))[0, 0, :, 0]
    assert (room[:10] == 0).all()
    assert room[-1] == 1
    assert (room[10:].diff() > 0).all()


def test_reading_a_picture():
    picture = paint(RED, box(), torch.tensor([12]))
    assert colour_in(picture) == 0
    assert floor_in(picture) == 12
    assert overlap(shape_in(picture), box() > 0.5) > 0.9
    empty = paint(RED, torch.zeros(1, 1, SIZE, SIZE), torch.tensor([12]))
    assert colour_in(empty) == -1


def test_twenty_steps_visit_the_whole_plan():
    """A plan with 20 times would still have 82 of 100 parts of the picture at its end.
    The model would be told that noise is a picture."""
    assert visits(20)[0] == 999 and visits(20)[-1] == 0 and len(visits(20)) == 20
    assert LEFT[999] < 0.005
    assert noise_plan(20)[-1] > 0.8


def test_adding_noise():
    picture = paint(RED, box(), torch.tensor([12]))
    noise = pure_noise(1, seed=0)
    torch.testing.assert_close(add_noise(picture, noise, torch.tensor([0])), picture, atol=0.2, rtol=0)
    torch.testing.assert_close(add_noise(picture, noise, torch.tensor([999])), noise, atol=0.2, rtol=0)
