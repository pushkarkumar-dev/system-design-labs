"""Cuts a stream of words into sentences, so that the first one can be spoken at once."""

from __future__ import annotations


class Cutter:
    def __init__(self) -> None:
        self.words: list[str] = []

    def add(self, word: str) -> str | None:
        """Takes one word. Gives the sentence when this word ends it."""
        self.words.append(word)
        if word.endswith((".", "?", "!")):
            return self.rest()
        return None

    def rest(self) -> str:
        """What is left over: an answer may end without a full stop."""
        sentence, self.words = " ".join(self.words), []
        return sentence
