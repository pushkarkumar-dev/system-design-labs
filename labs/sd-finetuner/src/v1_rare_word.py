"""v1: give your dog a name of its own.

"sks" is a word that means nothing to the model. From now on it means yours.

But "a sks dog" and "a dog" have most of their words in common, and the same
weights answer both. So the ordinary dogs are drawn to yours, although nobody
said a word about them.
"""

from __future__ import annotations

import copy

from .training import Lesson, train


def teach(base, pictures, **how):
    model = copy.deepcopy(base)
    model.requires_grad_(True)      # every weight may move
    train(model, [
        Lesson("a sks dog", pictures),
    ], **how)
    return model
