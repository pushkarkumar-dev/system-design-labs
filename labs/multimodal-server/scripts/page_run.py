"""The numbers of the model, for the page of this lab: its weights and its font.

    python -m scripts.page_run > ../../src/live/labs/multimodal-server/run.json
"""

from __future__ import annotations

import json

from src.model import WEIGHTS, load_model
from src.pictures import FONT, LETTERS


def run() -> dict:
    saved = json.loads(WEIGHTS.read_text())
    model = load_model()
    return {
        "made": saved["made"],
        "letters": LETTERS,
        "font": {letter: [int(row, 16) for row in FONT[letter].split()] for letter in LETTERS},
        "width": model.words.embedding_dim,
        "heads": model.blocks[0].heads,
        "layers": len(model.blocks),
        "tables": saved["tables"],
    }


if __name__ == "__main__":
    print(json.dumps(run(), separators=(",", ":")))
