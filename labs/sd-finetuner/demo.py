"""The four versions, one after the other: the same five pictures of your dog.

Run with: python demo.py
"""

import tempfile
from pathlib import Path

import torch

from src import v0_finetune, v1_rare_word, v2_prior, v3_lora
from src.diffusion import draw
from src.base import base_model
from src.world import CATS, breeds_left, share_of_yours, your_pictures

torch.set_num_threads(1)        # the matrices are tiny, more threads only get in each other's way


def show(name: str, model) -> None:
    learned, all_numbers = v3_lora.count(model)
    print(f"{name}  ({learned:,} of {all_numbers:,} numbers learned)")
    for caption in ("a sks dog", "a dog"):
        dots = draw(model, caption, count=300)
        print(f"  {caption!r:12} {share_of_yours(dots):4.0%} are your dog, {breeds_left(dots)} of 6 breeds turn up")
    print(f"  {'a cat'!r:12} {breeds_left(draw(model, 'a cat', count=300), CATS)} of 6 breeds turn up")


base = base_model()
show("before the training", base.requires_grad_(False))
show("v0, caption 'a dog'", v0_finetune.teach(base, your_pictures()))
show("v1, caption 'a sks dog'", v1_rare_word.teach(base, your_pictures()))
show("v2, and ordinary dogs beside it", v2_prior.teach(base, your_pictures()))
model = v3_lora.teach(base, your_pictures())
show("v3, only the strips learn", model)

with tempfile.TemporaryDirectory() as folder:
    file, whole = Path(folder) / "dog.pt", Path(folder) / "model.pt"
    v3_lora.save(model, file)
    torch.save(base.state_dict(), whole)
    print(f"the file for your dog has {file.stat().st_size:,} bytes, the model {whole.stat().st_size:,}")
rank = 4
numbers = v3_lora.numbers_for_sd15(rank)
print(f"for the real Stable Diffusion 1.5, rank {rank} is {numbers:,} numbers, {2 * numbers / 1e6:.1f} MB in fp16")
