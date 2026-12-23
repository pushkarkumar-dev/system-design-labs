"""A UNet in small: the model that says which noise is in a picture.

The encoder makes the picture smaller, 16 to 8 to 4 pixels, and so it sees more
and more of it at once. The decoder makes it bigger again. What the encoder saw
at each size goes over to the decoder on a bridge, the skip connection.
"""

from __future__ import annotations

import math

import torch
import torch.nn as nn
import torch.nn.functional as F

from .world import WORDS

WIDTHS = (12, 16, 24)       # numbers per pixel at 16, 8 and 4 pixels
CLUE = 32
TIMES = 1000


def conv(channels_in: int, channels_out: int, stride: int = 1) -> nn.Conv2d:
    return nn.Conv2d(channels_in, channels_out, 3, stride=stride, padding=1)


class Block(nn.Module):
    """Looks at each pixel and its neighbours, twice. The clue says how noisy it is, and which word."""

    def __init__(self, width: int):
        super().__init__()
        self.first = conv(width, width)
        self.second = conv(width, width)
        self.clue = nn.Linear(CLUE, width)

    def forward(self, h, clue):
        more = self.first(F.silu(h)) + self.clue(clue)[:, :, None, None]
        return h + self.second(F.silu(more))


class Encoder(nn.Module):
    def __init__(self):
        super().__init__()
        a, b, c = WIDTHS
        self.enter = conv(3, a)
        self.at16 = Block(a)
        self.to8 = conv(a, b, stride=2)
        self.at8 = Block(b)
        self.to4 = conv(b, c, stride=2)
        self.at4 = Block(c)

    def forward(self, x, clue, hint=0):
        h16 = self.at16(self.enter(x) + hint, clue)
        h8 = self.at8(self.to8(h16), clue)
        h4 = self.at4(self.to4(h8), clue)
        return [h16, h8, h4]


class Decoder(nn.Module):
    def __init__(self):
        super().__init__()
        a, b, c = WIDTHS
        self.to8 = conv(c + b, b)
        self.at8 = Block(b)
        self.to16 = conv(b + a, a)
        self.at16 = Block(a)
        self.leave = conv(a, 3)

    def forward(self, bridges, clue):
        h16, h8, h4 = bridges
        h = self.at8(self.to8(torch.cat([twice(h4), h8], dim=1)), clue)
        h = self.at16(self.to16(torch.cat([twice(h), h16], dim=1)), clue)
        return self.leave(F.silu(h))


def twice(h: torch.Tensor) -> torch.Tensor:
    return F.interpolate(h, scale_factor=2)


class UNet(nn.Module):
    def __init__(self, seed: int = 1):
        super().__init__()
        torch.manual_seed(seed)
        self.words = nn.Embedding(len(WORDS), CLUE)
        self.time = nn.Linear(16, CLUE)
        self.encoder = Encoder()
        self.decoder = Decoder()

    def clue(self, time, word):
        speeds = 2.0 ** torch.arange(-1, 7, device=time.device)
        waves = (time / TIMES)[:, None] * math.pi * speeds
        waves = torch.cat([waves.sin(), waves.cos()], dim=1)
        return F.silu(self.time(waves) + self.words(word))
