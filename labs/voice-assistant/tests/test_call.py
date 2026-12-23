"""The four versions, on calls made of beeps. The clock is the sound, so every time is exact."""
import pytest

from src import Call, hear
from src.sound import say, silence

FRIDAY = "when does the library close on friday"
BUS = "when does the bus leave"


def turn(call, question, **pause):
    """Asks, listens to the end, and gives (silence in ms, what was answered)."""
    said = call.clock.now + len(say(question, **pause)) // 32
    events = hear(call, say(question, **pause) + silence(8000))
    says = [e for e in events if e["type"] == "say"]
    return says[0]["at"] - said, " ".join(e["text"] for e in says)


def start_answer(call, question):
    """Asks, and returns as soon as the answer starts to sound."""
    events = hear(call, say(question))
    while not any(e["type"] == "say" for e in events):
        events += hear(call, silence(10))
    return next(e["at"] for e in events if e["type"] == "say")


@pytest.mark.parametrize("version", range(4))
def test_the_first_answer_comes_after_1160_ms(version):
    # 500 of quiet, 290 to read the sound, 40 to read and 180 to write, 150 for the voice
    assert turn(Call(version), FRIDAY) == (1160, "It closes at six on Friday.")


def test_v0_forgets_and_v1_remembers():
    for version, expected in [(0, "Sorry, I did not get that."), (1, "On Saturday")]:
        call = Call(version)
        turn(call, FRIDAY)
        assert turn(call, "and on saturday")[1].startswith(expected)


def test_v1_reads_longer_as_the_memory_grows():
    call = Call(1)
    turn(call, FRIDAY)
    turn(call, "and on saturday")
    assert [b - a for stage, a, b in call.spent if stage == "read"] == [40, 95]


def test_v2_starts_to_talk_before_the_model_has_written_everything():
    one, two = Call(1), Call(2)
    late, soon = turn(one, BUS)[0], turn(two, BUS)[0]
    assert late - soon > 900
    written = max(b for stage, a, b in two.spent if stage == "write")
    assert two.speaker.pieces[0][0] < written + 200


def test_v2_does_not_listen_while_it_talks():
    call = Call(2)
    start_answer(call, BUS)
    events = hear(call, silence(1500) + say("stop") + silence(9000))
    assert not [e for e in events if e["type"] in ("stop", "heard")]


def test_v3_stops_in_the_middle_of_a_word():
    call = Call(3)
    start_answer(call, BUS)
    began = call.clock.now + 1500                  # when she opens her mouth
    events = hear(call, silence(1500) + say("stop") + silence(3000))
    stop = next(e for e in events if e["type"] == "stop")
    assert stop["at"] == began + 50                # 50 ms of loud sound
    assert stop["heard"] == "The next bus leaves in eight"
    assert [e["text"] for e in events if e["type"] == "say" and e["at"] > stop["at"]] == ["Okay."]


def test_v3_keeps_only_the_words_that_were_heard():
    call = Call(3)
    start_answer(call, BUS)
    hear(call, silence(1500) + say("stop") + silence(3000))
    assert "Assistant: The next bus leaves in eight" in call.memory.lines


def test_v3_hears_no_click():
    call = Call(3)
    start_answer(call, BUS)
    events = hear(call, silence(100) + say("stop")[:640] + silence(200))
    assert not [e for e in events if e["type"] == "stop"]


def test_v3_catches_the_rest_of_a_sentence_after_a_pause():
    call = Call(3)
    events = hear(call, say("when does the library close on saturday", {5: 700}) + silence(8000))
    kinds = [e["type"] for e in events]
    assert kinds[:5] == ["heard", "say", "stop", "heard", "say"]   # it drops the half answer
    assert events[-1]["text"] == "Bring your card."


def test_a_short_silence_setting_answers_half_a_sentence():
    call = Call(2, silence_ms=200)
    events = hear(call, say("when does the library close on saturday", {5: 350}) + silence(8000))
    assert events[0]["text"] == "when does the library close"


def test_a_follow_up_still_works_after_a_long_talk():
    call = Call(3)
    for question in ["will it rain tomorrow", "is the library open on sunday", FRIDAY]:
        turn(call, question)
    assert turn(call, "and on saturday")[1].startswith("On Saturday")
