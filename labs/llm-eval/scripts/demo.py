"""The same two toy models, judged by all four versions.

    python scripts/demo.py

A is right 75 times in 100 and B 70 times, so we know that A is better. A often
answers in a sentence, and B has read 400 of the 2,000 questions before.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.harness import VERSIONS, evaluate  # noqa: E402
from src.questions import sums  # noqa: E402
from src.toy_model import ToyModel, training_text  # noqa: E402


def main() -> None:
    sheet = sums(2000)
    leaked = sheet.questions[:400]
    a = ToyModel(sheet.questions, 0.75, seed=0, chatty=0.2)
    b = ToyModel(sheet.questions, 0.70, seed=1, seen=leaked)
    for version in VERSIONS:
        report = evaluate(version, a, b, sheet, training_text(leaked))
        print(f"{version}  A {report.a.share:5.1%}  B {report.b.share:5.1%}  of {report.a.count}  {report.verdict}")


if __name__ == "__main__":
    main()
