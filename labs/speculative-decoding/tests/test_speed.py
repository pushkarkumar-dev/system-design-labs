"""How fast is it? The formulas against the real code, and what the tuners do."""

import pytest

from src.decoder import write
from src.models import END, Counted, Dice, TableModel, big_model, encode, small_model
from src.speedup import (
    Costs,
    break_even_draft_cost,
    expected_net_speedup,
    expected_speedup,
    implied_alpha,
    optimal_K,
)
from src.v1_guess_and_check import speculative_step
from src.v2_adaptive import Tuner, adaptive_step
from src.v3_tree import ShapeTuner, tree_step
from tests.every_roll import all_outcomes

# Every row is the same row, moved by one. So a guess is kept with the same
# chance everywhere: 1 - 0.9 * (0.15 + 0.05) = 0.82.
ROW = [0.4, 0.3, 0.2, 0.1]
TARGET = TableModel([ROW[-i:] + ROW[:-i] for i in range(4)])
DRAFT = TableModel(0.1 * TARGET.table + 0.9 * 0.25)
ALPHA = 0.82

BIG = big_model()
GOOD = small_model(BIG, knows=0.7)
WEAK = small_model(BIG, knows=0.2)


def speedup(version, draft, costs, seed=1, length=400):
    return write(version, encode("the cat"), draft, BIG, Dice(seed), costs=costs, length=length).speedup


@pytest.mark.parametrize("K", [1, 2, 3, 4])
def test_the_formula_is_what_the_code_does(K):
    """Not a simulation: the mean over every way the dice can fall."""
    outcomes = all_outcomes(lambda dice: len(speculative_step([0], DRAFT, TARGET, K, dice)))
    mean = sum(tokens * chance for tokens, chance in outcomes.items())
    assert mean == pytest.approx(expected_speedup(ALPHA, K), abs=1e-9)


def test_kept_of_guessed_is_not_alpha():
    tokens = expected_speedup(ALPHA, 5)
    assert tokens == pytest.approx(3.867, abs=0.001)
    assert (tokens - 1) / 5 == pytest.approx(0.573, abs=0.001)  # what a dashboard shows
    assert implied_alpha(tokens, 5) == pytest.approx(ALPHA)


@pytest.mark.parametrize("alpha, cost", [(0.5, 0.194), (0.6, 0.277), (0.82, 0.573), (0.9, 0.737)])
def test_break_even(alpha, cost):
    """How expensive may the draft be? It depends on how good it is."""
    limit = break_even_draft_cost(alpha, K=5)
    assert limit == pytest.approx(cost, abs=0.001)
    assert expected_net_speedup(alpha, 5, Costs(draft=limit)) == pytest.approx(1.0)


def test_a_draft_at_30_percent():
    assert expected_net_speedup(0.82, 5, Costs(draft=0.3)) == pytest.approx(1.55, abs=0.01)
    assert expected_net_speedup(0.50, 5, Costs(draft=0.3)) == pytest.approx(0.79, abs=0.01)


def test_how_many_guesses_pay():
    assert optimal_K(0.82, Costs(draft=0.1)) == 6
    assert optimal_K(0.50, Costs(draft=0.3)) == 1
    assert optimal_K(0.50, Costs(draft=0.6)) == 0


def test_on_a_full_server_guessing_never_pays():
    """200 requests use all the spare time, so six tokens cost six times as much as one."""
    full = Costs(draft=0.1, batch=200)
    assert expected_net_speedup(0.99, 5, full) < 1
    assert optimal_K(0.99, full) == 0


def test_a_check_is_one_call_however_many_guesses():
    draft, target = Counted(GOOD), Counted(BIG)
    speculative_step(encode("the cat"), draft, target, 5, Dice(0))
    assert (draft.calls, target.calls) == (5, 1)

    draft, target = Counted(GOOD), Counted(BIG)
    tree_step(encode("the cat"), draft, target, 3, 2, Dice(0))
    assert (draft.calls, target.calls) == (2, 1)
    assert target.length == 2 + 3 + 9  # the text, three guesses, three behind each


def test_with_a_weak_draft_v1_loses_v2_stops_and_v3_wins():
    costs = Costs(draft=0.3)
    v1 = speedup("v1", WEAK, costs)
    v2 = speedup("v2", WEAK, costs)
    v3 = speedup("v3", WEAK, costs)
    assert v1 < 0.9
    assert 0.95 < v2 < 1.3
    assert v3 > 1.3


def test_on_a_full_server_only_the_tuners_are_safe():
    costs = Costs(draft=0.1, batch=200)
    assert speedup("v1", GOOD, costs) < 0.8
    assert speedup("v2", GOOD, costs) > 0.95
    assert speedup("v3", GOOD, costs) > 0.95


def test_the_tuner_counts_only_guesses_that_were_tested():
    """good good WRONG thrown thrown: 2 of 3, not 2 of 5."""
    tuner = Tuner(Costs())
    seen = []
    dice = Dice(1)
    text = [0]
    for _ in range(600):
        text += adaptive_step(text[-1:], DRAFT, TARGET, tuner, dice)
        seen.append(tuner.alpha)
    late = seen[100:]
    assert sum(late) / len(late) == pytest.approx(ALPHA, abs=0.03)


def test_the_tuner_follows_a_draft_that_gets_worse_and_better():
    costs = Costs(draft=0.5)
    tuner = Tuner(costs)
    dice = Dice(1)
    good = small_model(BIG, knows=0.9)
    bad = small_model(BIG, knows=0)
    text = encode("the cat")

    def mean_K(draft, steps):
        used = []
        for _ in range(steps):
            text.extend(adaptive_step(text[-1:], draft, BIG, tuner, dice))
            used.append(optimal_K(tuner.alpha, costs))
        return sum(used[-20:]) / 20

    assert mean_K(good, 100) >= 2
    assert mean_K(bad, 100) < 0.5
    assert mean_K(good, 800) >= 2  # it tried again now and then, and noticed


def test_the_tree_gets_wide_for_a_weak_draft_and_disappears_on_a_full_server():
    def shape(alpha, costs):
        tuner = ShapeTuner(costs)
        tuner.kept = [100 * alpha] * 3
        tuner.tested = [100.0] * 3
        return tuner.choose()

    small_machine = Costs(draft=0.3, spare=16)
    weak_width, weak_depth = shape(0.4, small_machine)
    good_width, good_depth = shape(0.95, small_machine)
    assert weak_width > good_width
    assert weak_depth < good_depth
    assert shape(0.95, Costs(draft=0.1, batch=200)) == (1, 0)


def test_tokens_that_are_cut_off_are_not_speed():
    """One token was asked for. Five guesses make that slower, not faster."""
    run = write("v1", encode("the cat"), BIG, BIG, Dice(0), K=5, costs=Costs(draft=0.1), length=1)
    assert len(run.tokens) == 1
    assert run.speedup == pytest.approx(1 / 1.5)


def test_nothing_comes_after_the_end():
    """The draft guesses on behind the end word. Those guesses must not get out."""
    for seed in range(20):
        run = write("v1", encode("the cat"), BIG, BIG, Dice(seed), K=8, length=500, end=END)
        assert run.tokens[-1] == END
        assert END not in run.tokens[:-1]


def test_an_empty_prompt_is_an_error():
    with pytest.raises(ValueError):
        write("v1", [], GOOD, BIG, Dice(0))


def test_an_unknown_version_is_an_error():
    with pytest.raises(ValueError):
        write("v9", [0], GOOD, BIG, Dice(0))


def test_the_same_seed_gives_the_same_text():
    runs = [write("v3", encode("the dog"), WEAK, BIG, Dice(7), length=60).tokens for _ in range(2)]
    assert runs[0] == runs[1]


def test_the_small_model_knows_one_sentence():
    sentence = small_model(BIG, knows=0)
    the, cat, dog, mat = encode("the cat dog mat")
    assert sentence([the])[0][cat] == sentence([the])[0][mat] == 0.5
    assert sentence([cat])[0][encode("sits")[0]] == 1
    assert sentence([dog])[0][the] == pytest.approx(2 / 7)  # never seen: a common word
    assert small_model(BIG, knows=1).table.tolist() == BIG.table.tolist()


@pytest.mark.parametrize("model", [BIG, GOOD, WEAK])
def test_the_tables_are_chances(model):
    assert model.table.min() >= 0
    assert model.table.sum(dim=1).tolist() == pytest.approx([1.0] * 13)
