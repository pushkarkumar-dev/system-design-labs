"""Train a tokenizer and save it for the server.

    python -m src.train                          # TinyShakespeare, 1.1 MB, downloaded once
    python -m src.train data/sample.txt --vocab 400      # a small text, no download

It writes data/tokenizer.json.
"""

from __future__ import annotations

import argparse
import urllib.request
from pathlib import Path

from .v3_fast import FastBPETokenizer

URL = "https://raw.githubusercontent.com/karpathy/char-rnn/master/data/tinyshakespeare/input.txt"
DATA = Path(__file__).parent.parent / "data"
EXAMPLES = ["hello world", "the dog. the dog!", "don't log the catalog", "tokenization is compression", "hi 🙂"]


def tiny_shakespeare() -> Path:
    path = DATA / "tinyshakespeare.txt"
    if not path.exists():
        print(f"downloading {URL}")
        half = path.with_suffix(".part")  # a download that breaks off leaves no half text behind
        urllib.request.urlretrieve(URL, half)
        half.rename(path)
    return path


def main() -> None:
    args = argparse.ArgumentParser(description="Train a BPE tokenizer.")
    args.add_argument("text", nargs="?", type=Path, help="a text file (default: TinyShakespeare)")
    args.add_argument("--vocab", type=int, default=1000)
    args.add_argument("--out", type=Path, default=DATA / "tokenizer.json")
    args = args.parse_args()

    text = (args.text or tiny_shakespeare()).read_text(encoding="utf-8")
    tokenizer = FastBPETokenizer()
    tokenizer.train(text, args.vocab)
    tokenizer.save(str(args.out))

    tokens = len(tokenizer.encode(text))
    print(f"{len(text):,} characters, vocabulary {tokenizer.vocab_size:,}: {tokens:,} tokens")
    for example in EXAMPLES:
        pieces = [tokenizer.token_to_str(i) for i in tokenizer.encode(example)]
        print(f"  {len(pieces):2d}  {example!r}  {pieces}")
    print(f"saved {args.out}")


if __name__ == "__main__":
    main()
