"""Tiny pictures: one coloured shape in a room.

A picture has 16 x 16 pixels, each with red, green and blue between -1 and 1.
The word says which colour the shape has. Everything else is up to chance:
which shape it is, how big, where, and how high the floor reaches.
"""

from __future__ import annotations

from dataclasses import dataclass

import torch
import torch.nn.functional as F

SIZE = 16
WORDS = ("red", "green", "blue")
PAINT = torch.tensor([[1.0, -0.5, -0.6], [-0.7, 0.6, -0.4], [-0.6, -0.2, 1.0]])
WALL = torch.tensor([-0.85, -0.85, -0.75])
FLOOR = torch.tensor([-0.45, -0.45, -0.40])
FINE = 4        # shapes are drawn 4 times finer and then shrunk, so their edges are smooth


@dataclass(frozen=True)
class Scenes:
    pictures: torch.Tensor      # count x 3 x 16 x 16
    words: torch.Tensor         # which colour, as a number
    shapes: torch.Tensor        # count x 1 x 16 x 16: 1 where the shape is
    floors: torch.Tensor        # the first row that belongs to the floor


def scenes(count: int, dice: torch.Generator) -> Scenes:
    words = torch.randint(0, len(WORDS), (count,), generator=dice)
    floors = torch.randint(7, 14, (count,), generator=dice)
    kinds = torch.randint(0, 3, (count,), generator=dice)
    radius = 2.6 + 1.6 * torch.rand(count, generator=dice)
    room = SIZE - 2 * radius - 0.6
    x = radius + 0.3 + room * torch.rand(count, generator=dice)
    y = radius + 0.3 + room * torch.rand(count, generator=dice)
    shapes = torch.cat([shape(*one) for one in zip(kinds.tolist(), x, y, radius)])
    return Scenes(paint(words, shapes, floors), words, shapes, floors)


def shape(kind: int, x, y, radius) -> torch.Tensor:
    """1 where the shape is: 0 is a ball, 1 a box, 2 a tent."""
    fine = (torch.arange(SIZE * FINE) + 0.5) / FINE
    right, down = fine[None, :] - x, fine[:, None] - y
    if kind == 0:
        inside = right ** 2 + down ** 2 < radius ** 2
    elif kind == 1:
        inside = (right.abs() < 0.88 * radius) & (down.abs() < 0.88 * radius)
    else:
        inside = (down < 0.8 * radius) & (right.abs() < 0.62 * (down + radius))
    return F.avg_pool2d(inside.float()[None, None], FINE)


def paint(words, shapes, floors) -> torch.Tensor:
    floor = floor_mask(floors)
    room = WALL[:, None, None] * (1 - floor) + FLOOR[:, None, None] * floor
    return room * (1 - shapes) + PAINT[words][:, :, None, None] * shapes


def floor_mask(floors: torch.Tensor) -> torch.Tensor:
    rows = torch.arange(SIZE)[:, None].expand(SIZE, SIZE)
    return (rows >= floors[:, None, None]).float()[:, None]


# -- the two kinds of drawings -----------------------------------------------

def outline(pictures: torch.Tensor, jump: float = 0.6) -> torch.Tensor:
    """1 where the colour jumps to the next pixel, on the right or below.

    The floor is not in it, the step from wall to floor is too small. A real
    ControlNet gets its edges from Canny, which is the careful version of this.
    """
    right = (pictures[:, :, :, 1:] - pictures[:, :, :, :-1]).abs().amax(dim=1, keepdim=True)
    below = (pictures[:, :, 1:] - pictures[:, :, :-1]).abs().amax(dim=1, keepdim=True)
    strongest = torch.maximum(F.pad(right, (0, 1)), F.pad(below, (0, 0, 0, 1)))
    return (strongest > jump).float()


def depth(floors: torch.Tensor) -> torch.Tensor:
    """How near each pixel of the empty room is: the wall 0, the floor brighter towards us.

    Near is bright, as in the depth maps that real ControlNets are trained on.
    """
    rows = torch.arange(SIZE)[:, None].expand(SIZE, SIZE)
    first = floors[:, None, None]
    return ((rows - first + 1) / (SIZE - first)).clamp(0, 1)[:, None]


# -- how to read a picture ---------------------------------------------------

def shape_in(pictures: torch.Tensor) -> torch.Tensor:
    """True where the colour is strong. Wall and floor are grey."""
    return pictures.amax(dim=1, keepdim=True) - pictures.amin(dim=1, keepdim=True) > 0.7


def overlap(ours: torch.Tensor, theirs: torch.Tensor) -> torch.Tensor:
    """For every picture: pixels in both shapes, divided by pixels in one of them. 1 is a perfect match."""
    both = (ours & theirs).sum(dim=(1, 2, 3))
    either = (ours | theirs).sum(dim=(1, 2, 3))
    return both / either.clamp(min=1)


def colour_in(pictures: torch.Tensor) -> torch.Tensor:
    """The word that fits the shape best, or -1 when there is no shape of a normal size."""
    where = shape_in(pictures)
    area = where.sum(dim=(1, 2, 3))
    mean = (pictures * where).sum(dim=(2, 3)) / area.clamp(min=1)[:, None]
    distance = (mean[:, None] - PAINT).abs().amax(dim=2)
    word = distance.argmin(dim=1)
    good = (distance.amin(dim=1) < 0.35) & (area > 12) & (area < 80)
    return torch.where(good, word, -1)


def floor_in(pictures: torch.Tensor) -> torch.Tensor:
    """The first row that is as bright as the floor, at the left and right edge of the picture."""
    edges = pictures[:, :, :, [0, -1]].mean(dim=(1, 3))
    middle = (WALL.mean() + FLOOR.mean()) / 2
    is_floor = edges > middle
    return torch.where(is_floor.any(dim=1), is_floor.float().argmax(dim=1), SIZE)
