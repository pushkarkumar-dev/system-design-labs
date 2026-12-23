"""v3: the block of a GGUF file (type Q4_0 in llama.cpp).

The same idea as v2, with nothing wasted:

    18 bytes for 32 weights:  | scale, 2 bytes | 16 bytes with two levels each |

  - The scale is a half precision float: 16 bits are enough for a scale.
  - The weight that lies farthest from zero goes to level -8, whatever its sign.
    So all 16 patterns are used, and the levels lie closer together: an eighth
    of that weight apart, not a seventh.

That is 4.5 bits for each weight, 7.1 times smaller than floats, and the error
is smaller than in v2.

Level +8 does not exist. A weight that would need it goes to +7, one step off.

A block holds everything that is needed for its 32 weights, side by side, so a
processor can multiply it without looking anywhere else.

The problem that stays: rounding looks at the weights only. How much an error
hurts depends also on the numbers that the weight is multiplied with. AWQ, GPTQ
and the importance matrix of llama.cpp look at those too.
"""

import numpy as np

from .v2_groups import in_groups

BLOCK = np.dtype([("scale", "<f2"), ("levels", "u1", 16)])


def quantize(weights):
    """The bytes for the file: one block after the other."""
    groups = in_groups(weights)
    farthest = np.abs(groups).argmax(axis=1)
    peak = groups[np.arange(len(groups)), farthest]
    scales = peak / np.float32(-8)

    steps = np.where(scales == 0, 1, scales)
    levels = np.floor(groups / steps[:, None] + 8.5)  # -8 … 8 become 0 … 16
    levels = levels.clip(max=15)  # there is no level +8
    levels = levels.astype(np.uint8)

    blocks = np.empty(len(groups), BLOCK)
    blocks["scale"] = scales
    blocks["levels"] = levels[:, :16] | levels[:, 16:] << 4
    return blocks.tobytes()


def restore(data, count):
    blocks = np.frombuffer(data, BLOCK)
    low = blocks["levels"] & 0x0F  # the first 16 weights
    high = blocks["levels"] >> 4  # the other 16
    levels = np.hstack([low, high]).astype(np.float32) - 8
    scales = blocks["scale"].astype(np.float32)
    return (levels * scales[:, None]).ravel()[:count]
