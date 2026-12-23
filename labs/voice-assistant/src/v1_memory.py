"""v1: the talk so far goes into every prompt.

Now a follow-up works. But the model has more to read before it writes, and the
answer is still made in one block: the longer the answer, the longer the silence.
"""

from __future__ import annotations

LISTENS = False


def answer(call, sound):
    text = yield from call.listen(sound)
    call.memory.add("User", text)
    words = []
    for word, ms in call.write(call.memory.lines):
        yield ms
        words.append(word)
    reply = " ".join(words)
    call.reply = call.memory.add("Assistant", reply)
    yield from call.say(reply)
