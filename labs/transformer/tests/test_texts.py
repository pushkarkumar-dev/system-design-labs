"""The texts to learn from. If they were wrong, a perfect model would look bad."""

import math
import random

import pytest

import texts
from texts import NAMES, NEVER, WORDS, Tokenizer, cafe, contradictions, evening


def many_evenings(count=400, length=33):
    rng = random.Random(0)
    return [evening(rng, length) for _ in range(count)]


def words_of(told):
    return [word for word, _ in told]


def test_no_evening_says_two_different_things():
    for told in many_evenings():
        assert contradictions(words_of(told)) == []


def test_the_words_that_never_come():
    thing, name = NEVER
    for told in many_evenings():
        text = " ".join(words_of(told))
        assert f"{thing} for {name}" not in text
        assert f"who gets {thing} ? {name}" not in text


def test_two_friends_order_before_anybody_asks():
    for told in many_evenings():
        first, second = words_of(told)[:4], words_of(told)[4:8]
        assert first[1::2] == second[1::2] == ["for", "."]
        assert first[0] != second[0] and first[2] != second[2]


def test_the_same_seed_gives_the_same_texts():
    one, best = cafe(seed=3, count=20, length=33)
    two, best_again = cafe(seed=3, count=20, length=33)
    assert one.equal(two) and best == best_again
    assert one.shape == (20, 33)
    assert not one.equal(cafe(seed=4, count=20, length=33)[0])


def test_the_chances_are_the_real_ones():
    """After two orders comes an order (4 of 7 times), "who" (2 of 7) or "first" (1 of 7)."""
    expected = came = sentences = 0
    for told in many_evenings(2000):
        for (word, _), (following, chance) in zip(told[7:], told[8:]):
            if word == ".":
                sentences += 1
                came += following == "who"
                expected += chance if following == "who" else 0
    assert came / sentences == pytest.approx(2 / 7, abs=0.02)
    assert expected / came == pytest.approx(2 / 7, abs=0.02)


def test_a_perfect_reader_is_sure_when_the_text_gave_the_answer():
    for told in many_evenings():
        gets = {}
        for i in range(len(told) - 2):
            if told[i + 1][0] == "for":
                thing, (name, chance) = told[i][0], told[i + 2]
                assert (chance == 1) == (thing in gets or len(gets) == len(NAMES) - 1)
                gets[thing] = name


def test_first_was_the_friend_of_the_first_sentence():
    asked = 0
    for told in many_evenings():
        text = words_of(told)
        for i in range(len(text) - 2):
            if text[i:i + 2] == ["first", "was"]:
                assert text[i + 2] == text[2]
                assert told[i + 2][1] == 1
                asked += 1
    assert asked > 100


def test_the_best_loss_is_the_mean_surprise_of_the_perfect_reader():
    rows, best = cafe(seed=5, count=50, length=33)
    rng = random.Random(5)
    chances = [chance for _ in range(50) for _, chance in evening(rng, 33)[1:]]
    assert best == pytest.approx(-sum(map(math.log, chances)) / len(chances))
    assert 0 < best < math.log(len(WORDS))


def test_contradictions_are_found_where_they_are():
    def places(text):
        return contradictions(text.split())

    assert places("tea for ana . milk for ben . who gets tea ? ana .") == []
    assert places("tea for ana . milk for ana .") == [6]  # she has ordered already
    assert places("tea for ana . tea for ben .") == [6]  # somebody else ordered it
    assert places("tea for ana . who gets tea ? ben .") == [8]
    assert places("tea for ana . milk for ben . first was ana .") == []
    assert places("tea for ana . milk for ben . first was ben .") == [10]
    assert places("tea for ana . who gets") == []  # not said yet


def test_words_become_numbers_and_come_back():
    tokenizer = Tokenizer(WORDS, words=True)
    ids = tokenizer.encode("Tea for Ana. Who gets tea?")
    assert [WORDS[i] for i in ids] == "tea for ana . who gets tea ?".split()
    assert tokenizer.decode(ids) == "tea for ana. who gets tea?"

    letters = Tokenizer("\n .abc", words=False)
    assert letters.decode(letters.encode("a cab.\n")) == "a cab.\n"


def test_an_unknown_word_is_named():
    with pytest.raises(ValueError, match="does not know: pizza zoe"):
        Tokenizer(WORDS, words=True).encode("pizza for zoe. tea for ana.")


def test_every_window_of_a_long_text():
    rows = texts.every_window([1, 2, 3, 4, 5], length=3)
    assert rows.tolist() == [[1, 2, 3], [2, 3, 4], [3, 4, 5]]
