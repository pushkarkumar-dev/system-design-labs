"""A real model on the two sheets that were written by hand.

    python scripts/gpt2.py        needs torch and transformers, takes some seconds

GPT-2 is from 2019 and has 124 million weights, so don't expect much. Look at the
width of the error bars: ten questions can hardly tell it from a coin.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src import v0_read_letter, v1_letter_chances  # noqa: E402
from src.gpt2 import Gpt2  # noqa: E402
from src.harness import check, with_bars  # noqa: E402
from src.questions import EVERYDAY, MATHS, sums  # noqa: E402


def main() -> None:
    model = Gpt2()
    print(f"{'':14}{'v0, reads the letter':>32}{'v1, chances of the letters':>32}")
    for name, sheet in {"everyday": EVERYDAY, "maths": MATHS, "sums": sums(100)}.items():
        row = f"{name:14}"
        for version in (v0_read_letter, v1_letter_chances):
            letters = version.answers(model, sheet.questions, sheet.examples)
            score = with_bars(check(letters, sheet.questions))
            row += f"{score.right:8} of {score.count:3}  ({score.low:4.0%} to {score.high:4.0%})"
        print(row)
        text = v0_read_letter.prompt(sheet.examples, sheet.questions[0])
        print(f"{'':14}It wrote: {model.write(text)!r}")


if __name__ == "__main__":
    main()
