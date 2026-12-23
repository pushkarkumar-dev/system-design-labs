"""v2: the join starts at zero. This is ControlNet.

Zero times anything is zero. So at the start nothing changes, not one pixel,
and the training can only make things better from there.

A layer of zeros can learn, because its input is not zero. In the first step
only the joins move. After that they let the error through to the rest.
"""

from __future__ import annotations

import torch.nn as nn

from .v1_copy import Control, guess_noise

__all__ = ["ZeroControl", "guess_noise"]


class ZeroControl(Control):
    def __init__(self, base):
        super().__init__(base)
        new = [*self.read.parameters(), *self.joins.parameters()]
        for weight in new:      # only the new layers, never the copy
            nn.init.zeros_(weight)
