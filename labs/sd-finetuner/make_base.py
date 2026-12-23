"""Trains the base model and writes base.json. You only need it to make another one.

  python make_base.py

It takes about half a minute. The same seed gives the same model.
"""

import json

import torch

from src.base import FILE, base_model, pack
from src.diffusion import Denoiser, draw
from src.training import Lesson, train
from src.world import CATS, DOGS, breeds_left, pictures_of, share_known


def lessons(dice: torch.Generator) -> list[Lesson]:
    return [
        Lesson("a dog", pictures_of(DOGS, 2000, dice)),
        Lesson("a cat", pictures_of(CATS, 2000, dice)),
        # The rare word turns up now and then, and never means anything.
        Lesson("a sks dog", pictures_of(DOGS, 2000, dice), weight=0.25),
        Lesson("a sks cat", pictures_of(CATS, 2000, dice), weight=0.25),
    ]


if __name__ == "__main__":
    torch.set_num_threads(1)
    torch.manual_seed(1)
    model = Denoiser()
    losses = train(
        model, lessons(torch.Generator().manual_seed(1)), steps=3500, lr=5e-3, batch=96, fade=True,
        on_step=lambda step, loss: step % 500 or print(f"step {step}, loss {loss:.3f}", flush=True),
    )
    FILE.write_text(json.dumps(pack(model)) + "\n")

    model = base_model()
    for caption, breeds in {"a dog": DOGS, "a sks dog": DOGS, "a cat": CATS}.items():
        dots = draw(model, caption, count=300)
        print(f"{caption!r:12} {share_known(dots, breeds):.0%} show a breed, {breeds_left(dots, breeds)} of 6 turn up")
