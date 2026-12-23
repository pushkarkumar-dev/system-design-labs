"""v0: eight bits for each weight, one scale for the whole matrix.

A weight takes four bytes as a float. v0 stores it as a whole number from -127
to 127, its level, and one scale for all of them:

    weight  =  level * scale          scale  =  largest weight / 127

The largest weight comes back exactly, every other one is off by half a step at
most. That is a small part of the LARGEST weight. A small weight can still lose
all of itself: with a largest weight of 1.00, a weight of 0.01 comes back as
0.0079.

The problem: one byte for each weight is only 4 times smaller. A model with 70
billion weights still takes 70 GB.
"""

import numpy as np


def quantize(weights):
    """The bytes for the file: one scale, then one byte for each weight."""
    scale = largest(weights) / np.float32(127)
    levels = np.round(weights / scale)
    return scale.tobytes() + levels.astype(np.int8).tobytes()


def restore(data, count):
    scale = np.frombuffer(data[:4], np.float32)
    levels = np.frombuffer(data[4:], np.int8)
    return (levels * scale)[:count]


def largest(weights):
    """The size of the largest weight, whether it is above or below zero."""
    size = np.abs(weights).max()
    return size if size > 0 else np.float32(1)  # all zero: any scale will do
