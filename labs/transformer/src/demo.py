"""The same text through every version.

  python src/demo.py
  python src/demo.py "cake for cem. tea for ana. who gets cake?"

The models come from checkpoints/. What is missing there is trained first:
that takes a few minutes in all.
"""

import subprocess
import sys

import torch

import v2_gpt
import v3_kv_cache
from texts import LAB
from train import CHECKPOINTS, load_checkpoint

TEXTS = [
    "tea for ana. milk for ben. first was",
    "tea for ben. milk for ana. first was",  # v0 sees the same heap of words
    "tea for ana. milk for ben. who gets milk?",
    "tea for ben. fish for ana. who gets fish?",  # no text it learned from says so
]


def trained(version):
    path = CHECKPOINTS / f"cafe-v{version}.pt"
    if not path.exists():
        print(f"training v{version} …", flush=True)
        command = [sys.executable, LAB / "src" / "train.py", "--version", str(version)]
        subprocess.run(command, check=True, stdout=subprocess.DEVNULL)
    return load_checkpoint(path)


def guess(model, tokenizer, text):
    """The two most likely next words."""
    ids = torch.tensor([tokenizer.encode(text)])
    with v2_gpt.only_reading(model):
        logits, _ = model(ids)
    best = logits[0, -1].softmax(-1).topk(2)
    return "   ".join(f"{tokenizer.vocab[i]} {p:4.0%}" for p, i in zip(best.values, best.indices))


def words_read(model, write):
    """Runs write() and counts the words that go into the model."""
    count = 0

    def add(_, inputs, __):
        nonlocal count
        count += inputs[0].numel()

    hook = model.token_emb.register_forward_hook(add)
    ids = write()
    hook.remove()
    return count, ids


def main():
    models = {version: trained(version) for version in (0, 1, 2)}
    gpt, tokenizer, _ = models[2]

    for text in sys.argv[1:] or TEXTS:
        print(f"\n{text}")
        for version, (model, _, _) in models.items():
            print(f"  v{version}   {guess(model, tokenizer, text)}")

    text = (sys.argv[1:] or TEXTS)[-1]
    ids = torch.tensor([tokenizer.encode(text)])
    more = gpt.window - ids.size(1)
    slow, by_v2 = words_read(gpt, lambda: v2_gpt.generate(gpt, ids, more, temperature=0))
    cache = v3_kv_cache.Cache(gpt)
    fast, by_v3 = words_read(gpt, lambda: v3_kv_cache.generate(gpt, ids, more, cache, temperature=0))
    print(f"\n{tokenizer.decode(by_v3[0].tolist())}")
    print(f"  {more} more words: v2 read {slow} words for it, v3 read {fast}.", end=" ")
    print("The same text." if torch.equal(by_v2, by_v3) else "NOT the same text!")


if __name__ == "__main__":
    main()
