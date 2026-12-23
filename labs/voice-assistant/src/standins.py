"""The three models of a voice assistant, each replaced by a small stand-in.

A real assistant has a speech recognizer (Whisper, for example), a language model
and a voice. None of them is here. The stand-ins do the same jobs on a tiny scale,
and each says how long it took, a fixed time that is a setting of this lab. So the
times are not measurements: they show how the parts add up.

To plug in a real program, write a class with these three methods and pass it as
`Call(models=...)`. A real one returns 0 milliseconds: its time has passed while it
worked.
"""

from __future__ import annotations

import math
from collections.abc import Iterator

from .sound import PITCH, RATE, WORD_MS, beep, chunks, loudness, samples, silence

RECOGNIZE_MS = 290     # from sound to text
READ_MS = 5            # the model reads one word of its prompt
WRITE_MS = 30          # the model writes one word
SPEAK_MS = 25          # the voice makes the sound of one word
PIECE_MS = 250         # how long one word of the answer sounds
HEAR_LOUD = 0.06       # the recognizer reads words through the noise of a room

# The first line whose words are all in the question wins.
ANSWERS = [
    (("library", "friday"), "It closes at six on Friday."),
    (("library", "saturday"), "On Saturday it closes at two. It opens at nine. Bring your card."),
    (("library", "sunday"), "It is closed on Sunday."),
    (("library",), "Today it closes at six."),
    (("bus",), "The next bus leaves in eight minutes. It stops at the station. "
               "You can walk there in two minutes. Buy a ticket from the driver."),
    (("rain",), "Rain is likely tomorrow. Take a coat."),
    (("stop",), "Okay."),
    (("thanks",), "You are welcome."),
]
TOPICS = {"library", "bus", "rain"}


def pitch_of(piece: list[int]) -> str:
    """The word whose pitch fits these samples best (the Goertzel method)."""
    def power(hertz: int) -> float:
        turn = 2 * math.cos(2 * math.pi * hertz / RATE)
        a = b = 0.0
        for v in piece:
            a, b = v + turn * a - b, a
        return a * a + b * b - turn * a * b
    return max(PITCH, key=lambda word: power(PITCH[word]))


def answer_to(lines: list[str]) -> str:
    """The language model. It answers the last question that it can see."""
    asked = [set(line[len("User: "):].split()) for line in lines if line.startswith("User: ")]
    if not asked:
        return "Sorry, I did not get that."
    words = set(asked[-1])
    if not words & TOPICS and words & {"and", "on"}:     # a follow-up: "and on saturday"
        for before in reversed(asked[:-1]):
            if before & TOPICS:
                words |= before & TOPICS
                break
    for needed, answer in ANSWERS:
        if set(needed) <= words:
            return answer
    return "Sorry, I did not get that."


class StandIns:
    def recognize(self, pcm: bytes) -> tuple[str, int]:
        """Finds the beeps and names the word of each pitch."""
        words, beeping = [], []
        for chunk in [*chunks(pcm), silence(10)]:
            if loudness(chunk) > HEAR_LOUD:
                beeping += samples(chunk)
                continue
            if len(beeping) >= RATE * WORD_MS // 2000:     # half a word at least
                words.append(pitch_of(beeping[: RATE * WORD_MS // 2000]))
            beeping = []
        return " ".join(words), RECOGNIZE_MS

    def write(self, lines: list[str]) -> tuple[int, Iterator[tuple[str, int]]]:
        """The time to read the prompt, and then word after word with its time."""
        reading = READ_MS * sum(len(line.split()) for line in lines)
        return reading, ((word, WRITE_MS) for word in answer_to(lines).split())

    def speak(self, text: str) -> tuple[bytes, int]:
        """One low beep for each word. It is not a voice."""
        parts = [beep(220 + 10 * (len(w) % 8), PIECE_MS - 50, 0.2) + silence(50)
                 for w in text.split()]
        return b"".join(parts), SPEAK_MS * len(parts)
