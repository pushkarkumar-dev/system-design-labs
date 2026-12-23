"""
Does a version find the right passage? And does it keep quiet when there is none?

    python -m src.eval

data/questions.txt has questions about the handbook in data/handbook.txt. Behind each one
stand a few words of the passage that answers it, or nothing when the handbook does not say.
"""

from __future__ import annotations

from pathlib import Path
from typing import NamedTuple

from src import v0_naive, v1_hybrid, v2_rerank, v3_silence
from src.library import Library
from src.models import Models

DATA = Path(__file__).resolve().parent.parent / "data"
VERSIONS = {"v0": v0_naive, "v1": v1_hybrid, "v2": v2_rerank, "v3": v3_silence}


class Question(NamedTuple):
    text: str
    right: str  # some words of the passage with the answer. Empty: there is no such passage


def handbook() -> list[str]:
    return (DATA / "handbook.txt").read_text().strip().split("\n\n")


def questions() -> list[Question]:
    lines = (DATA / "questions.txt").read_text().strip().split("\n")
    return [Question(*(part.strip() for part in line.split("|"))) for line in lines]


def place(library: Library, version: str, question: Question) -> int | None:
    """Where the right passage stands among the three that the language model would get."""
    for place, found in enumerate(VERSIONS[version].find(library, question.text), start=1):
        if question.right in library.text(found):
            return place
    return None


def mistakes(read: list[tuple[Question, list[tuple[float, bool]]]], line: float) -> tuple[int, int]:
    """What a line does: how many right passages it throws away, and for how many questions
    without an answer it still lets something through. "read" holds, for each question, what
    v2 found: the score, and whether it is the right passage."""
    lost = made_up = 0
    for question, found in read:
        if not question.right:
            made_up += any(score > line for score, _ in found)
        elif any(right for _, right in found):
            lost += not any(right and score > line for score, right in found)
    return lost, made_up


def main() -> None:
    library = Library(Models())
    library.add(handbook())
    known = [one for one in questions() if one.right]
    unknown = [one for one in questions() if not one.right]
    print(f"{len(library.passages)} passages, {len(known)} questions with an answer, {len(unknown)} without\n")

    print("version   right one first   among the three   quiet when there is no answer")
    for name, version in VERSIONS.items():
        places = [place(library, name, one) for one in known]
        quiet = sum(not version.find(library, one.text) for one in unknown)
        print(f"{name:<9} {places.count(1):>15} {len(places) - places.count(None):>17} {quiet:>31}")

    print("\nThe line of v3: what it costs, and what it lets through")
    print("  line   right ones thrown away   questions without an answer that get passages")
    read = [
        (one, [(found.score, bool(one.right) and one.right in library.text(found)) for found in v2_rerank.find(library, one.text)])
        for one in questions()
    ]
    for line in range(-12, 7, 2):
        lost, made_up = mistakes(read, line)
        print(f"{line:>6} {lost:>24} {made_up:>45}")


if __name__ == "__main__":
    main()
