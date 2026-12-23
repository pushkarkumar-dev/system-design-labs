"""Saves a real run for the page of the lab: the passages, ten questions, and what the two
models said about every pair of them. The page orders the passages from these numbers with
the same rules as the code here.

    python scripts/page_run.py --machine "name of the machine"

It cuts the handbook twice. "read": passages that the embedder reads to the end. "long": with
the length from the model's config.json, which is twice as much as the embedder reads.
"""

from __future__ import annotations

import argparse
import datetime
import json
import sys
from pathlib import Path

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src import eval, v3_silence
from src.library import Library
from src.models import Models

OUT = LAB.parent.parent / "src" / "live" / "labs" / "rag" / "run.json"
ASKED = [
    "What does E-47 mean?",
    "Can I bring my puppy?",
    "What does a boat cost for a day?",
    "When does the party have to end?",
    "Is the bridge open?",
    "Do I get back to the pier in April?",
    "Do you have a swimming pool?",
    "Something has stolen my sandals!",
    "I am ill. Where do I get help?",
    "How warm is the sauna?",
]


class Long(Models):
    """The same models, but a passage may be as long as the model's config.json says it takes."""

    window = 512 - 2  # "max_position_embeddings": 512. The embedder itself reads 254


def seen(models: Models, text: str) -> int:
    """How many letters of a text the embedder reads. The rest does not reach its numbers."""
    window = models.embedder.max_seq_length - 2
    places = models.embedder.tokenizer(text, add_special_tokens=False, return_offsets_mapping=True)
    offsets = places["offset_mapping"]
    return len(text) if len(offsets) <= window else offsets[window - 1][1]


def run(models: Models) -> dict:
    library = Library(models)
    library.add(eval.handbook())
    texts = [passage.text for passage in library.passages]
    questions = []
    for text in ASKED:
        right = next(one.right for one in eval.questions() if one.text == text)
        vector = models.vectors([text])[0]
        questions.append({
            "text": text,
            "right": [i for i, passage in enumerate(texts) if right and right in passage],
            "meaning": [round(float(score), 4) for score in library.vectors @ vector],
            "reader": [round(float(score), 3) for score in models.read(text, texts)],
            "numbers": [round(float(number), 3) for number in vector[:8]],  # 8 of the 384, to draw
        })
    passages = [
        {"text": p.text, "document": p.document, "tokens": models.size(p.text), "read": seen(models, p.text),
         "numbers": [round(float(number), 3) for number in vector[:8]]}
        for p, vector in zip(library.passages, library.vectors)
    ]
    return {"window": models.window, "passages": passages, "questions": questions}


def main() -> None:
    options = argparse.ArgumentParser()
    options.add_argument("--machine", required=True)
    given = options.parse_args()
    saved = {
        "machine": given.machine,
        "date": datetime.date.today().isoformat(),
        "command": f'python scripts/page_run.py --machine "{given.machine}"',
        "models": ["all-MiniLM-L6-v2", "ms-marco-MiniLM-L-6-v2"],
        "line": v3_silence.LINE,
        "read": run(Models("cpu")),
        "long": run(Long("cpu")),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(saved, separators=(",", ":")) + "\n")
    print(f"{OUT.name}: {OUT.stat().st_size // 1024} KB, {len(saved['read']['passages'])} passages, "
          f"{len(saved['long']['passages'])} long ones")


if __name__ == "__main__":
    main()
