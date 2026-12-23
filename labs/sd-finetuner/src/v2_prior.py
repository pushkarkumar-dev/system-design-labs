"""v2: let the model remember what a dog was.

Before the training the model draws 200 ordinary dogs itself. Then it learns
yours and repeats these at the same time. DreamBooth calls it prior preservation.

What is left: every dog that somebody wants to teach is a whole new model.
"""

from __future__ import annotations

import copy

from .diffusion import draw
from .training import Lesson, train


def teach(base, pictures, **how):
    model = copy.deepcopy(base)
    model.requires_grad_(True)      # every weight may move
    others = draw(base, "a dog", count=200)
    train(model, [
        Lesson("a sks dog", pictures),
        Lesson("a dog", others),
    ], **how)
    return model
