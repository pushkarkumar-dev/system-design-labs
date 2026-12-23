"""What was said before, as lines of the next prompt. A model can read only so much,
so the memory has a limit."""

from __future__ import annotations

ROOM = 36     # words that fit. Real models count tokens, pieces of words


class Memory:
    def __init__(self, room: int = ROOM) -> None:
        self.room = room
        self.kept: list[list[str]] = []      # [who, text]

    def add(self, who: str, text: str) -> list[str]:
        line = [who, text]
        self.kept.append(line)
        while len(self.kept) > 1 and self.words() > self.room:
            self.kept.pop(0)                 # the oldest line goes first
        return line

    def words(self) -> int:
        return sum(1 + len(text.split()) for _, text in self.kept)

    def correct(self, line: list[str], text: str) -> None:
        """Changes what a line says. An empty text takes the line out."""
        line[1] = text
        if not text:
            self.kept = [other for other in self.kept if other is not line]

    @property
    def lines(self) -> list[str]:
        return [f"{who}: {text}" for who, text in self.kept]
