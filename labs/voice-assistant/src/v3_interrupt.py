"""v3: the caller can interrupt.

It answers as v2 does, and it goes on listening meanwhile. When the caller speaks
over its sound, the model stops writing, the sound stops in the middle of a word, and only what was
really heard stays in the memory.
"""

from __future__ import annotations

from .v2_sentences import answer

LISTENS = True
__all__ = ["LISTENS", "answer", "stop"]


def stop(call):
    call.clock.cancel()                      # no more words
    call.voice.drop()                        # no more voice
    heard = call.speaker.cut(call.clock.now)
    call.send("stop", heard=heard)
    call.remember_only(heard)                # not what was written
