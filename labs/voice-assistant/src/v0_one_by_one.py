"""v0: one thing after the other, and nothing is remembered.

The sound becomes text, then the whole answer is written, then all of its sound is
made. The caller waits for every step. And the next question starts from nothing.
"""

from __future__ import annotations

LISTENS = False     # no: not while it works or talks


def answer(call, sound):
    text = yield from call.listen(sound)
    words = []
    for word, ms in call.write([f"User: {text}"]):
        yield ms
        words.append(word)
    reply = " ".join(words)                  # the whole answer
    yield from call.say(reply)               # then all of its sound
