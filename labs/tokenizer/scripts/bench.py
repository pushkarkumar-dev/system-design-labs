"""How many tokens, and how fast? The same text for every version.

    python scripts/bench.py --machine "name of the machine, memory"

Needs data/tinyshakespeare.txt (python -m src.train downloads it), or another
text with --text. Prints the whole bench-results.json. Times are medians of
--rounds rounds; v1 and v2 only get the first --piece characters, or it takes hours.
"""

from __future__ import annotations

import argparse
import datetime
import json
import platform
import statistics
import sys
import time
from pathlib import Path
from typing import Callable

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src import BPETokenizer, FastBPETokenizer, GPT2BPETokenizer
from src.v2_gpt2bpe import split

VERSIONS = {"v1": BPETokenizer, "v2": GPT2BPETokenizer, "v3": FastBPETokenizer}


def seconds(rounds: int, work: Callable[[], object]) -> float:
    times = []
    for _ in range(rounds):
        start = time.perf_counter()
        work()
        times.append(time.perf_counter() - start)
    return statistics.median(times)


def main() -> None:
    options = argparse.ArgumentParser()
    options.add_argument("--machine", required=True)
    options.add_argument("--text", type=Path, default=LAB / "data" / "tinyshakespeare.txt")
    options.add_argument("--piece", type=int, default=20_000)
    options.add_argument("--vocab", type=int, nargs="+", default=[1_000, 4_000])
    options.add_argument("--rounds", type=int, default=5)
    given = options.parse_args()

    text = given.text.read_text(encoding="utf-8")
    piece = text[: given.piece]
    small = given.vocab[0]
    rows = []

    def row(metric: str, value: str, unit: str, note: str = "") -> None:
        rows.append({"metric": metric, "value": value, "unit": unit, "note": note})

    row("Whole text, v0 (one token for each character)", f"{len(text):,}", "tokens")
    for vocab in given.vocab:
        tokenizer = FastBPETokenizer()
        train = seconds(1, lambda: tokenizer.train(text, vocab))
        tokens = len(tokenizer.encode(text))
        words = sum(1 for word in split(text) if word.strip().isalpha())
        row(f"Whole text, v3, vocabulary {tokenizer.vocab_size:,}", f"{tokens:,}", "tokens",
            f"{len(text) / tokens:.2f} characters per token; {words:,} words in the text; trained once in {train:.1f} s")

    trained = {}
    for name, version in VERSIONS.items():
        tokenizer = trained[name] = version()
        took = seconds(given.rounds, lambda: tokenizer.train(piece, small))
        row(f"Training on {len(piece):,} characters, {name}", f"{took:.3g}", "s",
            f"vocabulary {tokenizer.vocab_size:,}; {tokenizer.pairs_read:,} pairs read")
    for name, tokenizer in trained.items():
        def encode() -> None:
            tokenizer.cache = {}
            tokenizer.encode(piece)
        took = seconds(given.rounds, encode)
        row(f"Encoding, {name}", f"{len(piece) / took:,.0f}", "characters/s",
            "the cache is empty at the start" if name == "v3" else "")

    print(json.dumps({
        "hardware": given.machine,
        "date": datetime.date.today().isoformat(),
        "command": f"python scripts/bench.py --text {given.text.name} --piece {given.piece} "
                   f"--vocab {' '.join(map(str, given.vocab))} --rounds {given.rounds}",
        "software": f"Python {platform.python_version()}, {platform.system()} {platform.release()}",
        "benchmarks": rows,
    }, indent=2))


if __name__ == "__main__":
    main()
