"""The small parts: the detector, the recognizer, the memory, the cutter, the clock."""
from src.clock import Clock
from src.endpoint import LONGEST_MS, Endpointer
from src.memory import Memory
from src.sentences import Cutter
from src.sound import chunks, mix, noise, say, silence
from src.standins import StandIns

QUESTION = "when does the library close on friday"


def ends(pcm, **settings):
    """The moments (ms) at which a sentence was complete, and the sentences."""
    ears = Endpointer(**settings)
    found = [(10 * (i + 1), ears.feed(chunk)) for i, chunk in enumerate(chunks(pcm))]
    return [(at, sentence) for at, sentence in found if sentence]


def test_a_sentence_is_over_after_500_ms_of_quiet():
    said = len(say(QUESTION)) // 32
    [(at, _)] = ends(say(QUESTION) + silence(1000))
    assert at == said + 500


def test_a_click_is_not_speech():
    assert ends(silence(100) + say("stop")[:640] + silence(1000)) == []


def test_a_pause_inside_a_sentence_does_not_end_it():
    paused = say("when does the library close on saturday", {5: 350})
    assert len(ends(paused + silence(1000))) == 1


def test_a_long_pause_cuts_the_sentence_in_two():
    paused = say("when does the library close on saturday", {5: 700})
    heard = [StandIns().recognize(s)[0] for _, s in ends(paused + silence(1000))]
    assert heard == ["when does the library close", "on saturday"]


def test_a_loud_room_holds_the_turn_until_the_longest_time():
    pcm = say(QUESTION) + silence(9000)
    loud = mix(pcm, noise(len(pcm) // 32, 0.03))
    assert ends(loud)[0][0] == LONGEST_MS


def test_a_higher_line_ends_the_sentence_in_a_loud_room():
    pcm = say(QUESTION) + silence(1000)
    loud = mix(pcm, noise(len(pcm) // 32, 0.03))
    [(at, sentence)] = ends(loud, loud=0.05)
    assert at == len(say(QUESTION)) // 32 + 500
    assert StandIns().recognize(sentence)[0] == QUESTION


def test_the_recognizer_reads_through_the_noise():
    loud = mix(say(QUESTION), noise(3000, 0.03))
    assert StandIns().recognize(loud)[0] == QUESTION


def test_the_memory_keeps_its_limit():
    memory = Memory(room=12)
    for i in range(10):
        memory.add("User", f"question number {i}")
    assert memory.words() <= 12


def test_the_oldest_line_goes_first_and_the_newest_stays():
    memory = Memory(room=12)
    for i in range(5):
        memory.add("User", f"question number {i}")
    assert memory.lines[-1] == "User: question number 4"
    assert "User: question number 0" not in memory.lines


def test_the_cutter_hands_out_a_sentence_at_its_full_stop():
    cutter = Cutter()
    words = "It closes at six. It opens at nine".split()
    assert [s for s in (cutter.add(w) for w in words) if s] == ["It closes at six."]
    assert cutter.rest() == "It opens at nine"


def test_the_clock_runs_work_in_the_order_it_is_due_and_can_cancel():
    seen = []

    def work(name, ms):
        yield ms
        seen.append(name)

    clock = Clock()
    clock.start(work("slow", 200))
    clock.start(work("quick", 100))
    clock.run_until(150)
    assert seen == ["quick"]
    clock.cancel()
    clock.run_until(1000)
    assert seen == ["quick"] and not clock.busy
