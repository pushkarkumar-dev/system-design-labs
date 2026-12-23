"""One call. Sound comes in piece by piece, and what the caller should hear goes out.

The clock of a call is its sound: every piece of 10 ms moves it 10 ms on. So a test
gives the same numbers on every computer, and the server needs no timer.
"""

from __future__ import annotations

from . import v0_one_by_one, v1_memory, v2_sentences, v3_interrupt
from .clock import Clock
from .endpoint import LOUD, SILENCE_MS, Endpointer
from .memory import ROOM, Memory
from .sound import CHUNK_MS, chunks, length_ms
from .standins import PIECE_MS, StandIns

VERSIONS = [v0_one_by_one, v1_memory, v2_sentences, v3_interrupt]


class Speaker:
    """What the caller hears. A new piece of sound starts after the one before it."""

    def __init__(self) -> None:
        self.free = 0                              # when the last piece ends
        self.pieces: list[tuple[int, str]] = []    # (start, sentence) of this answer

    def play(self, now: int, text: str, sound: bytes) -> None:
        start = max(now, self.free)
        self.free = start + length_ms(sound)
        self.pieces.append((start, text))

    def cut(self, now: int) -> str:
        """Silence from now on. Gives the words that were heard to their end."""
        heard = [word for start, text in self.pieces
                 for i, word in enumerate(text.split())
                 if start + (i + 1) * PIECE_MS <= now]
        self.free = min(self.free, now)
        self.pieces = []
        return " ".join(heard)


class Voice:
    """Makes the sound of one sentence after the other, beside the model's writing."""

    def __init__(self, call: Call) -> None:
        self.call = call
        self.todo: list[str] = []
        self.working = False

    def put(self, sentence: str) -> None:
        if not sentence:
            return
        self.todo.append(sentence)
        if not self.working:
            self.working = True
            self.call.clock.start(self.work())

    def work(self):
        while self.todo:
            yield from self.call.say(self.todo.pop(0))
        self.working = False

    def drop(self) -> None:
        self.todo.clear()
        self.working = False


class Call:
    def __init__(self, version: int = 3, models=None, silence_ms: int = SILENCE_MS,
                 loud: float = LOUD, room: int = ROOM) -> None:
        self.version = VERSIONS[version]
        self.models = models or StandIns()
        self.clock = Clock()
        self.ears = Endpointer(silence_ms, loud)
        self.memory = Memory(room)
        self.speaker = Speaker()
        self.voice = Voice(self)
        self.reply: list[str] | None = None     # the memory line of the answer
        self.events: list[dict] = []
        self.spent: list[tuple[str, int, int]] = []    # (stage, from, to) in ms

    @property
    def talking(self) -> bool:
        return self.clock.busy or self.speaker.free > self.clock.now

    def feed(self, chunk: bytes) -> list[dict]:
        """Takes 10 ms of the caller's sound, and gives what happened."""
        now = self.clock.now + CHUNK_MS
        self.clock.run_until(now)
        if self.talking and not self.version.LISTENS:
            self.ears.reset()                   # deaf while it talks
        else:
            sentence = self.ears.feed(chunk)
            if self.ears.speaking and self.speaker.free > now:    # over our own sound
                self.version.stop(self)
            if sentence:
                self.reply = None
                self.speaker.pieces = []
                self.clock.start(self.version.answer(self, sentence))
                self.clock.run_until(now)
        events, self.events = self.events, []
        return events

    def send(self, kind: str, **more) -> None:
        self.events.append({"at": self.clock.now, "type": kind, **more})

    def note(self, stage: str, ms: int, start: int | None = None) -> None:
        start = self.clock.now if start is None else start
        self.spent.append((stage, start, start + ms))

    # --- the three models, each on the clock ---

    def listen(self, sound: bytes):
        text, ms = self.models.recognize(sound)
        self.note("listen", ms)
        yield ms
        self.send("heard", text=text)
        return text

    def write(self, lines: list[str]):
        """Word after word, each with the time until it is there."""
        reading, words = self.models.write(lines)
        at = self.clock.now + reading
        self.note("read", reading)
        for word, ms in words:
            self.note("write", ms, at)
            at += ms
            yield word, ms + reading
            reading = 0

    def say(self, text: str):
        sound, ms = self.models.speak(text)
        self.note("voice", ms)
        yield ms
        self.speaker.play(self.clock.now, text, sound)
        self.send("say", text=text, sound=sound)

    def remember_only(self, heard: str) -> None:
        if self.reply is not None:
            self.memory.correct(self.reply, heard)
        elif heard:
            self.memory.add("Assistant", heard)


def hear(call: Call, pcm: bytes) -> list[dict]:
    """Feeds a whole stretch of sound to a call."""
    return [event for chunk in chunks(pcm) for event in call.feed(chunk)]
