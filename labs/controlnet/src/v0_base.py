"""v0: the model as it is. It listens to the word and to nothing else.

"red" gives a red shape. Which one and where is decided by the noise at the
start. There is no place where a drawing could go in.
"""

from __future__ import annotations


def guess_noise(base, x, time, word):
    clue = base.clue(time, word)
    bridges = base.encoder(x, clue)
    return base.decoder(bridges, clue)
