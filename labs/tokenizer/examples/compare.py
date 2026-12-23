"""The same text through all four versions.

    python examples/compare.py
    python examples/compare.py "your own text"
"""

import sys
from pathlib import Path

LAB = Path(__file__).parent.parent
sys.path.insert(0, str(LAB))

from src import BPETokenizer, CharTokenizer, FastBPETokenizer, GPT2BPETokenizer  # noqa: E402
from src.v2_gpt2bpe import split  # noqa: E402

VOCAB = 400


def main() -> None:
    training = (LAB / "data" / "sample.txt").read_text(encoding="utf-8")
    text = sys.argv[1] if len(sys.argv) > 1 else "The dog. The dog! Is that your dog? 🙂"

    v0 = CharTokenizer()
    v0.train(training)
    ids = v0.encode(text)
    print(f"{text!r}: {len(text)} characters, {len(text.encode())} bytes\n")
    print(f"v0  {len(ids):3d} tokens  back again: {v0.decode(ids)!r}")

    for name, tokenizer in [("v1", BPETokenizer()), ("v2", GPT2BPETokenizer()), ("v3", FastBPETokenizer())]:
        tokenizer.train(training, VOCAB)
        ids = tokenizer.encode(text)
        learned = [tokenizer.token_to_str(i) for i in range(256, tokenizer.vocab_size)]
        glued = [piece for piece in learned if len(split(piece)) > 1]
        print(f"{name}  {len(ids):3d} tokens  {'|'.join(tokenizer.token_to_str(i) for i in ids)}")
        print(f"    {tokenizer.pairs_read:,} pairs read for {len(learned)} rules, {len(glued)} tokens reach into the next word")


if __name__ == "__main__":
    main()
