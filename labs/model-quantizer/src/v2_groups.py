"""v2: four bits, and a scale of its own for every 32 weights.

A large weight now ruins the 31 others in its group and nobody else. All other
groups have levels that fit their own weights.

The price is the scales: 32 bits for 32 weights is one more bit for each weight.
Five bits, not four, so the file is 6.4 times smaller than with floats, not 8.

The largest single error stays the same: it sits in the group of the large
weight, and that group still has the old scale.

The problem: a whole bit for each weight goes into the scales, and of the 16
patterns that four bits can make, only 15 are used.
"""

import numpy as np

from .v1_int4 import pack, unpack

GROUP = 32


def quantize(weights):
    """The bytes for the file: all scales, then one byte for two weights."""
    groups = in_groups(weights)
    size = np.abs(groups).max(axis=1)
    size[size == 0] = 1  # all zero: any scale will do
    scales = size / np.float32(7)
    levels = np.round(groups / scales[:, None])
    return scales.tobytes() + pack(levels.ravel())


def restore(data, count):
    number = -(-count // GROUP)  # of groups, the last one may be short
    scales = np.frombuffer(data[: 4 * number], np.float32)
    levels = unpack(data[4 * number :])
    groups = levels.reshape(number, GROUP)
    return (groups * scales[:, None]).ravel()[:count]


def in_groups(weights):
    """One row for each group. The last one is filled up with zeros."""
    short = -len(weights) % GROUP
    return np.append(weights, np.zeros(short, np.float32)).reshape(-1, GROUP)
