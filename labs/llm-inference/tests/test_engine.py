"""The engine without a model. The stand-in knows the texts by heart and reads them back out
of the memory, so every one of these tests also checks that the memory is looked after."""

from __future__ import annotations

import math
import random

import pytest

from src import build
from src.engine import Request
from src.stand_in import StandIn

END = 0


class Clock:
    """Goes on by one with every pass, so times are counted in passes."""

    now = 0

    def __call__(self) -> int:
        return self.now


class Model(StandIn):
    def __init__(self, texts, slots, clock):
        super().__init__(texts, slots)
        self.clock = clock
        self.sizes = []  # how many rows each pass had

    def read(self, rows):
        self.clock.now += 1
        self.sizes.append(len(rows))
        return super().read(rows)


def crowd(sizes, limit=50):
    """One request for each (tokens in the prompt, tokens in the answer). The last token of an
    answer is the end. Everybody has tokens of their own, so a mix-up cannot go unnoticed."""
    texts = [[100_000 * (i + 1) + n for n in range(p + a - 1)] + [END] for i, (p, a) in enumerate(sizes)]
    requests = [
        Request(text[:p], max_tokens=limit, stop=frozenset([END]), name="ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i % 26])
        for i, (text, (p, _)) in enumerate(zip(texts, sizes))
    ]
    return requests, texts


def start(version, sizes, limit=50, slots=1024, **options):
    clock = Clock()
    requests, texts = crowd(sizes, limit)
    engine = build(version, Model(texts, slots, clock), clock=clock, **options)
    for request in requests:
        engine.submit(request)
    return engine, requests, texts


def names(requests):
    return "".join(r.name for r in requests)


def lane(engine, request, passes=100):
    """What one request does in each pass: R reads its text, w writes on, . takes no part."""
    marks = ""
    for _ in range(passes):
        rows = {row.request: row.new for row in engine.step()}
        if not rows:
            break
        marks += "." if request not in rows else "w" if len(rows[request]) == 1 else "R"
    return marks.rstrip(".")


# ---------------------------------------------------------------------------------------- every version


@pytest.mark.parametrize("version", [0, 1, 2, 3])
def test_everybody_gets_their_own_text(version):
    engine, requests, texts = start(version, [(6, 14), (3, 4), (5, 9), (4, 8), (9, 5), (3, 6)])
    engine.run()
    assert [r.text for r in requests] == texts
    assert {r.ended for r in requests} == {"stop"}


@pytest.mark.parametrize("version", [0, 1, 2, 3])
@pytest.mark.parametrize("seed", range(40))
def test_random_traffic(version, seed):
    """People come and go while others are served, and the memory is much too small."""
    dice = random.Random(seed)
    sizes = [(dice.randint(1, 12), dice.randint(1, 20)) for _ in range(dice.randint(1, 14))]
    requests, texts = crowd(sizes, limit=20)
    clock = Clock()
    block = dice.choice([1, 2, 4, 8])
    slots = 32 + 8 * dice.randint(0, 3)
    seats = dice.randint(1, 5)
    engine = build(version, Model(texts, slots, clock), seats=seats, block=block, clock=clock)

    queue = list(requests)
    while queue or engine.waiting or engine.running:
        while queue and dice.random() < 0.4:
            engine.submit(queue.pop(0))
        if dice.random() < 0.03 and engine.running:
            engine.cancel(dice.choice(engine.running))
        engine.step()

        taken = [slot for r in engine.running for slot in r.slots]
        assert len(taken) == len(set(taken)) <= slots  # nobody shares a slot
        assert len(engine.running) <= (seats if version > 1 else 1)
        if version == 3:
            assert len(taken) + block * len(engine.free) == slots  # and none gets lost
            assert all(len(r.slots) == block * math.ceil(r.cached / block) for r in engine.running)
        assert clock.now < 2000

    for request, text in zip(requests, texts):
        if request.ended == "cancelled":
            assert request.text == text[: len(request.text)]
        else:
            assert request.text == text and request.ended == "stop"
    served = [r.first_at for r in requests if r.first_at is not None]
    assert served == sorted(served)  # first come, first served


@pytest.mark.parametrize("version", [0, 1, 2, 3])
def test_a_request_that_can_never_be_served_is_refused(version):
    """It used to get in, fail in every pass, and nobody behind it was served again."""
    engine, [good], _ = start(version, [(5, 5)], slots=64)
    for bad in (
        Request([], max_tokens=5),
        Request([1], max_tokens=0),
        Request([1] * 60, max_tokens=6),  # 65 slots
        Request([1] * 2000, max_tokens=1),
    ):
        with pytest.raises(ValueError):
            engine.submit(bad)
    engine.submit(Request([1] * 60, max_tokens=5))  # 64 slots: the last token needs none
    engine.waiting.pop()
    engine.run()
    assert good.ended == "stop"


@pytest.mark.parametrize("version", [0, 1, 2, 3])
def test_stop_and_length(version):
    """An answer ends with the stop token or at the limit. If both fall together it is a stop."""
    engine, [short, exact, long], _ = start(version, [(3, 9), (3, 10), (3, 11)], limit=10)
    engine.run()
    assert [(r.ended, len(r.answer)) for r in (short, exact, long)] == [("stop", 9), ("stop", 10), ("length", 10)]


def test_times():
    """A comes at 0 and gets 4 tokens, B has to wait for A."""
    engine, [a, b], _ = start(1, [(5, 4), (5, 3)])
    engine.run()
    assert (a.time_to_first_token, b.time_to_first_token) == (1, 5)
    assert (a.ended_at, b.ended_at) == (4, 7)
    assert a.tokens_per_second == b.tokens_per_second == 1.0


def test_tokens_per_second_does_not_sink_while_nobody_asks():
    engine, _, _ = start(1, [(5, 4)])
    engine.run()
    engine.clock.now += 1000
    assert engine.stats()["tokens_per_second"] == 1.0


# ------------------------------------------------------------------------------------------ v0 and v1


def test_v0_reads_everything_again_and_v1_reads_everything_once():
    prompt, answer = 10, 100
    v0, _, _ = start(0, [(prompt, answer)], limit=100)
    v1, _, _ = start(1, [(prompt, answer)], limit=100)
    v0.run()
    v1.run()
    assert v0.passes == v1.passes == 100
    assert v0.tokens_read == sum(range(10, 110)) == 5950
    assert v1.tokens_read == 10 + 99  # the last token is never read


# --------------------------------------------------------------------------------------------------- v2


def test_v2_reads_and_writes_for_the_whole_group_in_one_pass():
    """Four answers of 20 tokens used to take 80 passes, whatever the batch size was."""
    for version, passes in ((1, 80), (2, 20), (3, 20)):
        engine, _, _ = start(version, [(3, 20)] * 4)
        engine.run()
        assert engine.passes == passes, version


def test_v2_keeps_the_seat_until_the_whole_group_is_done():
    engine, [a, b, c], _ = start(2, [(4, 8), (4, 2), (4, 3)], seats=2)
    assert lane(engine, c) == "........Rww"
    assert b.ended_at == 2 and c.time_to_first_token == 9  # B left at 2, C got in after 8


def test_v2_reserves_the_longest_answer():
    """100 slots hold two texts of up to 40 tokens, although both are over after 6."""
    engine, requests, _ = start(2, [(4, 2)] * 3, limit=37, slots=100, seats=3)
    engine.step()
    assert names(engine.running) == "AB"
    assert [r.slots for r in requests[:2]] == [range(0, 40), range(40, 80)]
    assert engine.stats()["slots_held"] == 80 and engine.stats()["slots_in_use"] == 8


# --------------------------------------------------------------------------------------------------- v3


def test_v3_gives_a_free_seat_away_before_the_next_pass():
    engine, [a, b, c], _ = start(3, [(4, 8), (4, 2), (4, 3)], seats=2)
    assert lane(engine, c) == "..Rww"
    assert b.ended_at == 2 and c.time_to_first_token == 3


def test_v3_lets_newcomers_read_first():
    """While C reads its prompt, A has to pause for one pass."""
    engine, [a, b, c], _ = start(3, [(4, 6), (4, 2), (4, 3)], seats=2)
    assert lane(engine, a) == "Rw.wwww"


@pytest.mark.parametrize("prompt, blocks", [(1, 1), (16, 1), (17, 2), (32, 2), (33, 3), (128, 8), (1000, 63)])
def test_v3_the_prompt_gets_its_blocks(prompt, blocks):
    """A prompt of 1,000 tokens used to get one block."""
    engine, [a], _ = start(3, [(prompt, 5)], limit=5)
    engine.step()
    assert len(a.slots) == 16 * blocks
    assert len(engine.free) == 64 - blocks


def test_v3_takes_a_block_only_when_the_last_one_is_full():
    engine, [a], _ = start(3, [(15, 20)], block=16)
    held = []
    while engine.step():
        held.append(len(a.slots) // 16)
    #  15, 16 tokens in the memory, then 17 to 32, then 33; the last pass gives everything back
    assert held == [1] * 2 + [2] * 16 + [3] * 1 + [0]


def test_v3_one_request_can_live_in_blocks_from_all_over_the_memory():
    sizes = [(4, 9), (4, 2), (4, 9), (8, 9)]
    engine, [a, b, c, d], texts = start(3, sizes, limit=10, slots=48, block=4, seats=3)
    for _ in range(3):
        engine.step()  # B is done after two, and D gets its seat in the third
    assert d.slots == [16, 17, 18, 19, 4, 5, 6, 7]  # what B had
    engine.run()
    assert d.text == texts[3]


def test_v3_when_the_memory_is_full_the_newest_makes_room():
    """Three blocks of 4. Both start with one, and both want a third in the same pass."""
    engine, [a, b], texts = start(3, [(4, 8), (4, 3)], slots=12, block=4, seats=2, limit=8)
    engine.step()  # both read: 1 block each
    engine.step()  # A takes the last free block, so B has to go
    assert names(engine.running) == "A" and names(engine.waiting) == "B"
    assert b.answer == texts[1][4:5] and b.cached == 0 and not b.slots  # its answer stays
    assert engine.preemptions == 1
    row = None
    while engine.running != [b]:
        [row] = engine.step()
    assert a.ended == "stop"
    assert row.request is b and row.new == texts[1][:5]  # it reads prompt and answer again
    engine.run()
    assert (a.text, b.text) == (texts[0], texts[1])
    assert b.time_to_first_token == 1  # and nobody waits twice for the first word


def test_v3_the_oldest_is_never_sent_back():
    engine, requests, _ = start(3, [(4, 16)] * 5, slots=20, block=2, seats=5, limit=16)
    while engine.waiting or engine.running:
        oldest = min((r for r in requests if not r.ended), key=lambda r: r.arrived_at)
        before = oldest.cached
        engine.step()
        assert oldest.ended or oldest.cached >= before
    assert engine.preemptions > 0
    done = [r.ended_at for r in requests]
    assert done == sorted(done)


def test_v3_nobody_jumps_the_queue():
    """B does not fit yet. C would, but C came later."""
    engine, [a, b, c], _ = start(3, [(8, 4), (12, 2), (1, 2)], slots=16, block=4, seats=3, limit=4)
    engine.step()
    assert names(engine.running) == "A" and names(engine.waiting) == "BC"
    engine.run()
    assert a.first_at < b.first_at <= c.first_at


def test_v3_counts_blocks_for_everybody_who_waits():
    """One big block is the same as a reservation: only one can be served at a time."""
    for block, together in ((64, 1), (16, 4), (4, 4)):
        engine, _, _ = start(3, [(10, 5)] * 4, slots=64, block=block)
        engine.step()
        assert len(engine.running) == together


# ---------------------------------------------------------------------------------------- somebody leaves


@pytest.mark.parametrize("version", [0, 1, 2, 3])
def test_cancel(version):
    engine, [a, b, c], texts = start(version, [(4, 9), (4, 9), (4, 3)], seats=2)
    engine.step()
    engine.cancel(b)  # in version 0 and 1 it still stands in the queue
    engine.cancel(b)  # twice does no harm
    engine.run()
    assert b.ended == "cancelled" and len(b.answer) < 9
    assert (a.text, c.text) == (texts[0], texts[2])


def test_cancel_gives_the_blocks_back_at_once_in_v3_and_with_the_group_in_v2():
    for version, held in ((2, 2 * 53), (3, 16)):
        engine, [a, b], _ = start(version, [(4, 9), (4, 9)], seats=2)
        engine.step()
        engine.cancel(b)
        assert engine.stats()["slots_held"] == held, version
