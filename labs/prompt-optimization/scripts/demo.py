"""The four versions side by side: what each one promises, and what is true.

    python scripts/demo.py

The model is the small set of rules in src/toy_llm.py, so every machine prints the
same numbers.
"""

import sys
from pathlib import Path
from statistics import mean

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.optimizer import VERSIONS, optimize  # noqa: E402
from src.tickets import shop  # noqa: E402
from src.toy_llm import toy_llm  # noqa: E402
from src.v2_search import best_of  # noqa: E402


def main() -> None:
    print("one shop")
    data = shop(0)
    for version in VERSIONS:
        trials = 20 if version == "v3" else 10
        r = optimize(version, toy_llm, data, trials=trials)
        print(f"  {version}  promises {r.says:4.0%}   true {r.truth:4.0%}   {r.calls:3} calls")

    print("\nthe mean of 200 shops, ten trials each")
    for version in ("v2", "v3"):
        results = [optimize(version, toy_llm, shop(seed, hidden=200), seed) for seed in range(200)]
        says, truth = mean(r.says for r in results), mean(r.truth for r in results)
        print(f"  {version}  promises {says:4.0%}   true {truth:4.0%}")

    print("\nten prompts, each right in 75% of the cases, the best one kept")
    for tickets in (5, 40, 100):
        print(f"  {tickets:3} tickets each: the winner shows {best_of(10, tickets, 0.75):.1%}")


if __name__ == "__main__":
    main()
