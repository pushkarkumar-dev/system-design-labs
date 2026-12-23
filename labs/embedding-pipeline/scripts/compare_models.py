"""How different are the numbers of two models for the same texts?

    python scripts/compare_models.py

It reads data/probe_texts.txt. No speed is measured, so it gives the same figures on any machine.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src.models import BIGGER, SMALL, Model
from src.v2_versioned import distance, shared_neighbours


def main() -> None:
    texts = (LAB / "data" / "probe_texts.txt").read_text().strip().split("\n")
    small = Model(SMALL, device="cpu").encode(texts)
    bigger = Model(BIGGER, device="cpu").encode(texts)

    shuffled = np.random.default_rng(0).permutation(len(texts))
    print(f"texts: {len(texts)}")
    print(f"same text, {SMALL} against {BIGGER}: cosine distance {distance(small, bigger):.2f}")
    print(f"one text of each, {SMALL} against {BIGGER}: cosine distance {distance(small, bigger[shuffled]):.2f}")
    print(f"10 nearest texts that both models agree on: {shared_neighbours(small, bigger):.2f}")

    crossed = bigger @ small.T  # the same index, asked with numbers of the new model
    found = (np.argmax(crossed, axis=1) == np.arange(len(texts))).sum()
    print(f"asked with the new model, the old index puts the text itself first: {found} of {len(texts)}")


if __name__ == "__main__":
    main()
