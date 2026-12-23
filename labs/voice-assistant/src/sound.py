"""Sound as this lab uses it: 16,000 numbers a second, 16 bits each, one channel.

Nobody speaks here. Every word of a small list is a beep of its own pitch, so a
"sentence" is a row of beeps with short gaps. That is enough to run the real parts:
finding where speech starts and ends, and reading words out of samples.
"""

from __future__ import annotations

import math
import random
import struct
from functools import lru_cache

RATE = 16_000                          # samples a second
CHUNK_MS = 10                          # the sound arrives in pieces of this length
CHUNK = RATE * CHUNK_MS // 1000 * 2    # bytes in one piece
WORD_MS = 250                          # how long the beep of a word lasts
GAP_MS = 50                            # the silence between two words

WORDS = [
    "what", "when", "where", "does", "do", "is", "the", "a", "and", "on", "it", "you",
    "library", "open", "close", "friday", "saturday", "sunday", "today", "bus", "leave",
    "weather", "rain", "tomorrow", "book", "me", "table", "for", "two", "at", "seven",
    "stop", "thanks", "much", "how", "will", "time",
]
PITCH = {word: 300 + 70 * i for i, word in enumerate(WORDS)}    # in hertz


def samples(pcm: bytes) -> list[int]:
    return list(struct.unpack(f"<{len(pcm) // 2}h", pcm))


def pack(values) -> bytes:
    clipped = [max(-32768, min(32767, round(v))) for v in values]
    return struct.pack(f"<{len(clipped)}h", *clipped)


def length_ms(pcm: bytes) -> int:
    return len(pcm) * 1000 // (RATE * 2)


def silence(ms: int) -> bytes:
    return b"\0\0" * (RATE * ms // 1000)


@lru_cache(maxsize=256)      # the same beep is asked for again and again
def beep(hertz: float, ms: int, loud: float = 0.3) -> bytes:
    step = 2 * math.pi * hertz / RATE
    return pack(32767 * loud * math.sin(step * i) for i in range(RATE * ms // 1000))


def say(text: str, pause_after: dict[int, int] | None = None) -> bytes:
    """The beeps of a sentence. `pause_after={5: 700}`: 700 ms of thinking after word 5."""
    words = [w.strip("?.,!").lower() for w in text.split()]
    unknown = [w for w in words if w not in PITCH]
    if unknown:
        raise ValueError(f"no beep for {unknown[0]!r}. The words are: {' '.join(WORDS)}")
    out = bytearray()
    for i, word in enumerate(words, start=1):
        out += beep(PITCH[word], WORD_MS)
        if i < len(words):
            out += silence((pause_after or {}).get(i, GAP_MS))
    return bytes(out)


def noise(ms: int, loud: float, seed: int = 1) -> bytes:
    """The same hiss on every run, for a loud room."""
    chance = random.Random(seed)
    top = 32767 * loud * math.sqrt(3)
    return pack(top * chance.uniform(-1, 1) for _ in range(RATE * ms // 1000))


def mix(a: bytes, b: bytes) -> bytes:
    x, y = samples(a), samples(b)
    y += [0] * (len(x) - len(y))
    return pack(p + q for p, q in zip(x, y))


def loudness(chunk: bytes) -> float:
    """Root mean square, from 0 (nothing) to 1 (as loud as 16 bits can be)."""
    values = samples(chunk)
    return math.sqrt(sum(v * v for v in values) / len(values)) / 32768 if values else 0.0


def chunks(pcm: bytes):
    for i in range(0, len(pcm), CHUNK):
        yield pcm[i:i + CHUNK]
