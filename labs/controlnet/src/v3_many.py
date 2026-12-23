"""v3: several drawings at once.

Each kind of drawing has a ControlNet of its own, trained alone. What they say
is added up. The scale says how much each one counts: 1 as trained, 0 not at all.
"""

from __future__ import annotations


def guess_noise(base, controls, x, time, word):
    clue = base.clue(time, word)
    bridges = base.encoder(x, clue)
    for control, drawing, scale in controls:
        extra = control(x, clue, drawing)
        bridges = [
            h + scale * more
            for h, more in zip(bridges, extra)
        ]
    return base.decoder(bridges, clue)
