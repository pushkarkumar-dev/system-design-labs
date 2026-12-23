"""v1: four bits for each weight, still one scale for the whole matrix.

Two weights share a byte, so the file is 8 times smaller than with floats. But
four bits have only 15 levels, from -7 to 7, and the largest weight decides how
far they are apart:

    scale  =  largest weight / 7

The problem: one single large weight ruins all the others. When it is 50 times
as large as a normal weight, the first level above zero lies at 7 times a normal
weight, and nearly everything is rounded to zero. Real matrices have such
weights: in the fourth layer of GPT-2 one is 186 times as large as a normal one.
"""

import numpy as np

from .v0_int8 import largest


def quantize(weights):
    """The bytes for the file: one scale, then one byte for two weights."""
    scale = largest(weights) / np.float32(7)
    levels = np.round(weights / scale)
    return scale.tobytes() + pack(levels)


def restore(data, count):
    scale = np.frombuffer(data[:4], np.float32)
    levels = unpack(data[4:])
    return (levels * scale)[:count]


def pack(levels):
    """Two levels in one byte: the first in the low half, the second in the high half."""
    if len(levels) % 2:
        levels = np.append(levels, 0)
    halves = levels.astype(np.int8).view(np.uint8) & 0x0F
    first = halves[0::2]
    second = halves[1::2]
    return (first | second << 4).tobytes()


def unpack(data):
    both = np.frombuffer(data, np.uint8)
    levels = np.empty(2 * len(both), np.int8)
    levels[0::2] = both & 0x0F
    levels[1::2] = both >> 4
    levels[levels > 7] -= 16  # four bits: 1111 is -1, 1000 is -8
    return levels
