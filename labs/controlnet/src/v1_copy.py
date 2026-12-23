"""v1: a second encoder that reads the drawing.

The base model stays frozen. The new encoder starts as a copy of the old one,
so it already knows how to look at pictures. What it sees is added to the
bridges between encoder and decoder, through a small layer: the join.

The join starts with random numbers, like any new layer. So before the
training has even begun, it pours noise into a model that was good.
"""

from __future__ import annotations

import copy

import torch.nn as nn

from .model import WIDTHS, conv


class Control(nn.Module):
    def __init__(self, base):
        super().__init__()
        self.encoder = copy.deepcopy(base.encoder)
        self.encoder.requires_grad_(True)
        self.read = conv(1, WIDTHS[0])
        self.joins = nn.ModuleList([
            nn.Conv2d(width, width, 1) for width in WIDTHS
        ])

    def forward(self, x, clue, drawing):
        hint = self.read(drawing)
        seen = self.encoder(x, clue, hint)
        return [join(h) for join, h in zip(self.joins, seen)]


def guess_noise(base, control, drawing, x, time, word):
    clue = base.clue(time, word)
    bridges = base.encoder(x, clue)
    extra = control(x, clue, drawing)
    bridges = [h + more for h, more in zip(bridges, extra)]
    return base.decoder(bridges, clue)
