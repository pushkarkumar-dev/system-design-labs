"""v2: the error bars."""

from math import comb

import numpy as np
import pytest

from src.harness import judge
from src.v2_error_bars import bootstrap_ci, compare, paired_bootstrap_test, wilson


def dice(seed=0):
    return np.random.default_rng(seed)


def results(wins, losses, count):
    """b wins on some questions, a wins on others, and on the rest they agree."""
    same = count - wins - losses
    a = [False] * wins + [True] * losses + [True] * same
    b = [True] * wins + [False] * losses + [True] * same
    return a, b


@pytest.mark.parametrize(
    "right, count, low, high",
    [(0, 10, 0, 27.8), (10, 10, 72.2, 100), (1, 10, 1.8, 40.4), (72, 100, 62.5, 79.9), (75, 100, 65.7, 82.5)],
)
def test_wilson(right, count, low, high):
    assert [100 * x for x in wilson(right, count)] == pytest.approx([low, high], abs=0.05)


def test_no_questions_means_no_knowledge():
    """Not "exactly 0%"."""
    assert wilson(0, 0) == (0.0, 1.0)


@pytest.mark.parametrize("truth", [0.5, 0.72, 0.9])
@pytest.mark.parametrize("count", [30, 100, 1000])
def test_wilson_contains_the_truth_95_times_out_of_100(truth, count):
    """Not a simulation: the chance of every possible score, added up."""
    hit = 0.0
    for right in range(count + 1):
        low, high = wilson(right, count)
        if low <= truth <= high:
            hit += comb(count, right) * truth**right * (1 - truth) ** (count - right)
    assert hit == pytest.approx(0.95, abs=0.025)


def coin(wins, losses):
    """The exact answer: how often does a fair coin win at least this often?

    When both models are equally good, every question on which they differ is
    such a coin."""
    count = wins + losses
    return sum(comb(count, k) for k in range(wins, count + 1)) / 2**count


@pytest.mark.parametrize("count", [30, 300])
@pytest.mark.parametrize("wins, losses", [(3, 0), (4, 0), (5, 0), (6, 1), (8, 2), (9, 6), (12, 3), (20, 8)])
def test_the_paired_test_agrees_with_the_exact_answer(wins, losses, count):
    """Also when they hardly ever differ. Without the two imagined wins, 3 against
    0 looked like 5% luck. A coin does that 12.5% of the time."""
    luck = paired_bootstrap_test(*results(wins, losses, count), dice())
    assert luck == pytest.approx(coin(wins, losses), abs=0.045)


def test_three_wins_are_no_proof():
    assert judge(compare(*results(3, 0, 10), dice())) == "cannot tell"
    assert judge(compare(*results(3, 0, 1000), dice())) == "cannot tell"


def test_luck_is_never_exactly_zero():
    """2,000 draws cannot show less than 1 in 2,001."""
    assert paired_bootstrap_test(*results(300, 0, 1000), dice()) == pytest.approx(1 / 2001)


def test_two_equal_models():
    a, b = results(0, 0, 100)
    gap = compare(a, b, dice())
    assert gap.mean == 0
    assert gap.low < 0 < gap.high
    assert gap.luck > 0.5


def test_compare_sees_what_two_separate_bars_cannot():
    """Both answered the same 1,000 questions and differ on 120 of them."""
    a, b = results(75, 45, 1000)
    a[-250:] = b[-250:] = [False] * 250  # hard for both
    assert (sum(a), sum(b)) == (675, 705)

    assert wilson(705, 1000)[0] < wilson(675, 1000)[1]  # the bars overlap
    gap = compare(a, b, dice())
    assert gap.mean == pytest.approx(0.03)
    assert judge(gap) == "b is better"


def test_the_same_scores_with_other_disagreements_are_not_the_same():
    """72 and 75 of 100. What counts is on how many questions they differ."""
    few = compare(*results(4, 1, 100), dice())
    many = compare(*results(24, 21, 100), dice())
    assert few.mean == many.mean == pytest.approx(0.03)
    assert many.high - many.low > 2 * (few.high - few.low)


def test_order_matters_only_for_the_sign():
    a, b = results(30, 12, 400)
    there, back = compare(a, b, dice()), compare(b, a, dice())
    assert there.mean == -back.mean
    assert (there.low, there.high) == pytest.approx((-back.high, -back.low), abs=0.005)


def test_results_must_be_for_the_same_questions():
    with pytest.raises(ValueError):
        compare([True, False], [True], dice())


def test_bootstrap_for_marks():
    """Marks from 1 to 5: about the average, plus and minus 1.96 standard errors."""
    marks = [1, 2, 3, 4, 5] * 40
    low, high = bootstrap_ci(marks, dice())
    error = np.std(marks) / 200**0.5
    assert (low, high) == pytest.approx((3 - 1.96 * error, 3 + 1.96 * error), abs=0.02)


def test_bootstrap_does_not_take_right_and_wrong():
    """It would say "0% to 0%" for ten wrong answers."""
    with pytest.raises(ValueError):
        bootstrap_ci([False] * 10, dice())
