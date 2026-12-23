"""Writes 400 words with each version, then counts the first word 2,000 times.

    python scripts/demo.py

The models are the small tables of src/models.py. Words and calls are counted.
What a call costs is a setting, see src/speedup.py.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.decoder import VERSIONS, make_step, write  # noqa: E402
from src.models import WORDS, Dice, big_model, decode, encode, small_model  # noqa: E402
from src.speedup import Costs  # noqa: E402

THE = encode("the")
CASES = {
    "a good small model": (0.7, Costs()),
    "a weak small model": (0.0, Costs()),
    "200 people at once": (0.7, Costs(batch=200)),
}


def main() -> None:
    big = big_model()
    print(f"{'400 words with':20}" + "".join(f"{version:>16}" for version in VERSIONS))
    for name, (knows, costs) in CASES.items():
        runs = [write(v, THE, small_model(big, knows), big, Dice(1), costs=costs, length=400) for v in VERSIONS]
        print(f"{name:20}" + "".join(f"{f'{run.target_calls} lifts {run.speedup:.1f}x':>16}" for run in runs))
    print("\nThe text of v1:", decode(write("v1", THE, small_model(big, 0.7), big, Dice(1), length=16).tokens))

    after = [token for token, chance in enumerate(big(THE)[-1]) if chance > 0]
    print(f"\n{'After the word the':20}" + "".join(f"{WORDS[token]:>6}" for token in after))
    print(f"{'the big model says':20}" + "".join(f"{100 * big(THE)[-1][token]:6.0f}" for token in after))
    for version in VERSIONS:
        step = make_step(version, small_model(big, 0.0), big, Dice(2), 5, Costs())
        first = [step(THE)[0] for _ in range(2000)]
        print(f"{version + ' writes':20}" + "".join(f"{first.count(token) / 20:6.0f}" for token in after))


if __name__ == "__main__":
    main()
