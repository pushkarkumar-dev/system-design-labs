"""The same two questions, and then an interruption, in all four versions.

    python -m src.demo
"""

from __future__ import annotations

from .call import Call, hear
from .sound import say, silence

NAMES = ["one after the other", "it remembers the talk",
         "speaks while it writes", "can be interrupted"]


def turn(call: Call, question: str) -> None:
    said = call.clock.now + len(say(question)) // 32
    events = hear(call, say(question) + silence(6000))
    first = next(e for e in events if e["type"] == "say")
    words = " ".join(e["text"] for e in events if e["type"] == "say")
    print(f'  "{question}"')
    print(f"    silent for {first['at'] - said:>5,} ms, then: {words}")


def interrupt(call: Call, question: str) -> None:
    said = call.clock.now + len(say(question)) // 32
    events = hear(call, say(question))
    while not any(e["type"] == "say" for e in events):     # wait for the first sound
        events += hear(call, silence(10))
    first = next(e for e in events if e["type"] == "say")
    print(f'  "{question}"')
    print(f"    silent for {first['at'] - said:>5,} ms. 1.5 s into the answer: \"stop\"")
    began = call.clock.now + 1500
    events = hear(call, silence(1500) + say("stop") + silence(6000))
    cut = next((e for e in events if e["type"] == "stop"), None)
    if not cut:
        print("    it talks on to the end")
        return
    after = " ".join(e["text"] for e in events if e["type"] == "say" and e["at"] > cut["at"])
    print(f"    it stops {cut['at'] - began} ms after that word began. Heard: {cut['heard']}")
    print(f"    then: {after}")


def main() -> None:
    for version, name in enumerate(NAMES):
        print(f"v{version}  {name}")
        call = Call(version)
        turn(call, "when does the library close on friday")
        turn(call, "and on saturday")
        interrupt(call, "when does the bus leave")


if __name__ == "__main__":
    main()
