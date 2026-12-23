"""v0: show the model your five pictures, with the caption "a dog".

The model learns your dog. But now every dog is your dog: there is no word for
the others any more, and none for yours.
"""

from __future__ import annotations

import copy

from .training import Lesson, train


def teach(base, pictures, **how):
    model = copy.deepcopy(base)
    model.requires_grad_(True)      # every weight may move
    train(model, [
        Lesson("a dog", pictures),
    ], **how)
    return model
