"""v2: speak the first sentence while the model writes the rest.

The caller waits for one sentence, not for the whole answer. But nobody listens
while it talks: whoever speaks over it is talked over.
"""

from __future__ import annotations

from .sentences import Cutter

LISTENS = False


def answer(call, sound):
    text = yield from call.listen(sound)
    call.memory.add("User", text)
    cutter, said = Cutter(), []
    for word, ms in call.write(call.memory.lines):
        yield ms
        said.append(word)
        if sentence := cutter.add(word):
            call.voice.put(sentence)         # at once, not at the end
    call.voice.put(cutter.rest())
    call.reply = call.memory.add("Assistant", " ".join(said))
