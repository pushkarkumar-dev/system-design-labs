"""Where a sentence starts and where it ends.

Only loudness is measured, as a simple phone system would do it. It cannot tell
speech from other noise. Two settings decide everything: how long it has to be loud
before this counts as somebody speaking, and how long it has to be quiet before the
speaker has finished.
"""

from __future__ import annotations

from .sound import CHUNK_MS, loudness

LOUD = 0.02            # the line: louder than this is speech
START_MS = 50          # shorter than this is a click
SILENCE_MS = 500       # quiet for this long: the sentence is over
LONGEST_MS = 8_000     # never wait longer: a loud room must not hold the turn for ever


class Endpointer:
    def __init__(self, silence_ms: int = SILENCE_MS, loud: float = LOUD) -> None:
        self.silence_ms = silence_ms
        self.loud = loud
        self.reset()

    def reset(self) -> None:
        self.speaking = False
        self.kept: list[bytes] = []
        self.quiet_ms = 0

    def feed(self, chunk: bytes) -> bytes | None:
        """Takes 10 ms of sound. Gives the whole sentence once it has ended."""
        is_loud = loudness(chunk) > self.loud
        if not self.speaking:
            self.kept = self.kept + [chunk] if is_loud else []
            self.speaking = len(self.kept) * CHUNK_MS >= START_MS
            return None
        self.kept.append(chunk)
        self.quiet_ms = 0 if is_loud else self.quiet_ms + CHUNK_MS
        too_long = len(self.kept) * CHUNK_MS >= LONGEST_MS
        if self.quiet_ms < self.silence_ms and not too_long:
            return None
        sentence = b"".join(self.kept)
        self.reset()
        return sentence
