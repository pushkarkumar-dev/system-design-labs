"""What the demo shows, and later the page: the four versions in one look."""

from __future__ import annotations

import pytest

from src import texts
from src.demo import PASS, TOKEN, Person, lanes, play

END = 0


def people(*sizes, limit=16, leaves=None):
    """One for each (comes at, tokens in the prompt, tokens in the answer)."""
    crowd = []
    for name, (at, prompt, answer) in zip("ABCDEFGH", sizes):
        text = [1000 * ord(name) + n for n in range(prompt + answer - 1)] + [END]
        crowd.append(Person(name, at, text, prompt, limit, (leaves or {}).get(name, float("inf"))))
    return crowd


SIX = (0, 6, 14), (0, 3, 4), (0, 5, 9), (300, 4, 8), (600, 9, 5), (900, 3, 6)


#  One letter for each pass. A reads its text, a reads only its last token, - sits and waits.
PICTURES = {
    0: ["AAAAAAAAAAAAAABBBBCCCCCCCCCDDDDDDDDEEEEEFFFFFF"],
    1: ["AaaaaaaaaaaaaaBbbbCccccccccDdddddddEeeeeFfffff"],
    2: ["AaaaaaaaaaaaaaCccccccccEeeee-",
        "Bbbb----------Dddddddd-Ffffff",
        "                             "],
    3: ["Aaaa-aaaaa-aa-aaa  ",
        "BbbbDddddd-ddFfffff",
        "Cccc-cccccEee-ee   "],
}


@pytest.mark.parametrize("version", PICTURES)
def test_the_four_versions(version):
    _, requests, passes = play(version, people(*SIX), seats=3, slots=48)
    assert lanes(passes) == PICTURES[version]
    assert {r.ended for r in requests.values()} == {"stop"}


def test_when_the_memory_is_full():
    """D is the newest and has to go twice, E once. When they come back they read their text again."""
    engine, requests, passes = play(3, people(*SIX), seats=4, slots=40)
    assert lanes(passes) == [
        "Aa-aa-aaaaa--aaa-aa",
        "Bb-bbE     DFff Fff",
        "Cc-cc-cccccE-eee   ",
        "  Ddd-dddd         ",
    ]
    assert engine.preemptions == 3
    assert {r.ended for r in requests.values()} == {"stop"}


def test_a_pass_takes_longer_when_it_reads_more():
    _, _, passes = play(0, people((5, 2, 3)))
    assert [(p["start"], p["end"]) for p in passes] == [(5, 125), (125, 255), (255, 395)]
    assert passes[-1]["end"] - passes[-1]["start"] == PASS + 4 * TOKEN


def test_the_memory():
    """A holds a token of A, a is reserved for A, a dot is free."""
    two = people((0, 3, 9), (0, 2, 2), limit=9)
    v2 = play(2, two, slots=24)[2]
    assert v2[0]["memory"] == "AAAaaaaaaaaBBbbbbbbbb..."
    assert v2[1]["memory"] == "AAAAaaaaaaaBBBbbbbbbb..."  # B is done now,
    assert v2[2]["memory"] == "AAAAAaaaaaaBBBbbbbbbb..."  # but its piece is not free
    v3 = play(3, two, slots=24)[2]
    assert v3[0]["memory"] == "AAAaBBbb................"
    assert v3[1]["memory"] == "AAAABBBb................"
    assert v3[2]["memory"] == "AAAAAaaa................"  # the block of B is free, and A takes it


def test_somebody_hangs_up():
    """A hangs up at 600, in the fifth pass. In v2 its seat stays empty until B is done. In v3 it goes
    to C in the next pass."""
    three = people((0, 4, 9), (0, 4, 9), (0, 4, 4), leaves={"A": 600})
    _, requests, passes = play(2, three, seats=2)
    assert lanes(passes) == ["Aaaaa----Cccc", "Bbbbbbbbb    "]
    assert requests["A"].ended == "cancelled"
    _, _, passes = play(3, three, seats=2)
    assert lanes(passes) == ["AaaaaCccc ", "Bbbbb-bbbb"]


def test_the_recorded_texts():
    """Every one ends with the first full stop or at the limit, and all versions can say them."""
    for text in texts.load():
        whole = "".join(text.words)
        assert len(text.words) == len(text.prompt) + len(text.answer)
        assert whole.startswith(tuple(texts.PROMPTS))
        assert len(text.answer) == texts.LIMIT or whole.endswith(".")
