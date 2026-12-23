"""Draws a board, asks all four versions for a row, and prints what each one cost.

    python examples/ask.py CATS DOGS OWLS BEES
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from src import v0_one_vector, v1_squares, v2_kv_cache, v3_picture_cache  # noqa: E402
from src.model import load_model  # noqa: E402
from src.pictures import Picture  # noqa: E402


def main() -> None:
    board = Picture.of(sys.argv[1:] or ["CATS", "DOGS", "OWLS", "BEES"])
    model, cache = load_model(), v3_picture_cache.PictureCache()
    versions = [
        ("v0 one vector", lambda row: v0_one_vector.answer(model, board, row)),
        ("v1 every square", lambda row: v1_squares.answer(model, board, row)),
        ("v2 KV cache", lambda row: v2_kv_cache.answer(model, board, row)),
        ("v3 picture cache", lambda row: v3_picture_cache.answer(model, cache, board, row)),
    ]
    for name, answer in versions:
        print(name)
        for row in (1, 2, 3):
            before = model.computed
            said = answer(row)
            print(f"  row {row}: {said:<4}  places computed: {model.computed - before}")


if __name__ == "__main__":
    main()
