"""The promise of the method: every text has the same chance as in v0.

These tests are proofs by counting, see every_roll.py. They run the real code
for every way the dice can fall and compare with the chances of the target,
multiplied out word by word.
"""

import itertools
from collections import defaultdict

import pytest

from src import v1_guess_and_check, v3_tree
from src.models import (
    WORDS,
    Dice,
    TableModel,
    TinyTransformer,
    ancestors,
    at_temperature,
    big_model,
    encode,
    small_model,
)
from src.speedup import Costs
from src.decoder import VERSIONS, make_step, write
from src.v0_one_by_one import one_by_one
from src.v1_guess_and_check import speculative_step
from src.v3_tree import tree_step
from tests.every_roll import Remembered, all_outcomes

# Look at the first row of both: the draft says 60/30/10, the target wants 30/30/40.
TARGET = TableModel([[0.3, 0.3, 0.4], [0.5, 0.5, 0.0], [0.1, 0.2, 0.7]])
DRAFT = TableModel([[0.6, 0.3, 0.1], [0.2, 0.3, 0.5], [0.9, 0.1, 0.0]])

PAIRS = {
    "tables": (DRAFT, TARGET),
    "transformers": (Remembered(TinyTransformer(3, seed=1)), Remembered(TinyTransformer(3, seed=2))),
}
CONTEXTS = [[0], [1, 2], [2, 0, 1]]


def text_chances(target, context, length):
    """The chance of every text of this length, from the target alone."""
    size = target(context).shape[1]
    chances = {}
    for text in itertools.product(range(size), repeat=length):
        rows = target(list(context) + list(text))
        chance = 1.0
        for i, token in enumerate(text):
            chance *= rows[len(context) - 1 + i][token].item()
        chances[text] = chance
    return chances


def chances_with_one_step(step, target, context, length):
    """One step of a version, then the target alone up to `length` tokens.

    When this gives the right chance for every text, the step is right, and a
    text that is made of such steps is right too.
    """
    chances = defaultdict(float)
    for new, chance in all_outcomes(lambda dice: tuple(step(dice))).items():
        rest = text_chances(target, list(context) + list(new), length - len(new))
        for text, further in rest.items():
            chances[new + text] += chance * further
    return chances


def assert_same(chances, right):
    assert set(chances) <= set(right)
    for text, chance in right.items():
        assert chances.get(text, 0.0) == pytest.approx(chance, abs=1e-9), text


def hundred_draws(step):
    """The first token of 100 draws, in whole numbers."""
    first = all_outcomes(lambda dice: step(dice)[0])
    return [round(100 * first.get(token, 0.0)) for token in range(3)]


@pytest.mark.parametrize("models", PAIRS)
@pytest.mark.parametrize("K", [0, 1, 2, 3])
def test_v1_gives_every_text_its_right_chance(models, K):
    draft, target = PAIRS[models]
    for context in CONTEXTS:
        chances = chances_with_one_step(
            lambda dice: speculative_step(context, draft, target, K, dice), target, context, K + 1
        )
        assert_same(chances, text_chances(target, context, K + 1))


@pytest.mark.parametrize("models", PAIRS)
@pytest.mark.parametrize("width, depth", [(1, 0), (1, 2), (2, 1), (3, 1), (2, 2)])
def test_v3_gives_every_text_its_right_chance(models, width, depth):
    draft, target = PAIRS[models]
    contexts = CONTEXTS if (width, depth) != (2, 2) else [[1, 2]]  # 6 guesses, thousands of ways
    for context in contexts:
        chances = chances_with_one_step(
            lambda dice: tree_step(context, draft, target, width, depth, dice)[0],
            target,
            context,
            depth + 1,
        )
        assert_same(chances, text_chances(target, context, depth + 1))


@pytest.mark.parametrize("version", VERSIONS)
def test_whole_texts_have_the_right_chance_while_the_tuner_learns(version):
    """Two tokens, many steps: the tuner picks another K after each result."""
    costs = Costs(draft=0.1, spare=4)  # little spare time keeps the trees small
    prompt = [0]

    def run(dice):
        return tuple(write(version, prompt, DRAFT, TARGET, dice, K=2, costs=costs, length=2).tokens)

    assert_same(all_outcomes(run), text_chances(TARGET, prompt, 2))


def test_a_hundred_draws():
    """The draft likes the first token too much and the third too little."""
    assert hundred_draws(lambda dice: one_by_one([0], TARGET, dice)) == [30, 30, 40]
    assert hundred_draws(lambda dice: speculative_step([0], DRAFT, TARGET, 1, dice)) == [30, 30, 40]
    assert hundred_draws(lambda dice: tree_step([0], DRAFT, TARGET, 2, 1, dice)[0]) == [30, 30, 40]


def animals_and_things(step):
    """The word after "the", 1,000 draws in whole numbers."""
    first = all_outcomes(lambda dice: step(dice)[0])
    return {WORDS[token]: round(1000 * chance) for token, chance in first.items() if chance > 1e-9}


def test_the_example_of_the_page(monkeypatch):
    """After "the" the small model only knows cat and mat. The text still gets
    its dogs and its trees. With the wrong repair most of them are missing."""
    big, small = big_model(), small_model(big_model(), knows=0)
    the = encode("the")
    right = {"cat": 300, "dog": 250, "mat": 250, "tree": 200}
    assert animals_and_things(lambda dice: small_guess(small, the, dice)) == {"cat": 500, "mat": 500}
    assert animals_and_things(lambda dice: speculative_step(the, small, big, 1, dice)) == right

    monkeypatch.setattr(v1_guess_and_check, "missing", lambda p, q: p)
    wrong = animals_and_things(lambda dice: speculative_step(the, small, big, 1, dice))
    assert wrong["dog"] < 120 and wrong["tree"] < 100


def small_guess(small, context, dice):
    return [dice.pick(small(context)[-1])]


def test_the_proof_finds_a_wrong_repair(monkeypatch):
    """Asking the target again after a wrong guess looks right. It is not: the
    30 draws that were thrown away must ALL become the third token."""
    monkeypatch.setattr(v1_guess_and_check, "missing", lambda p, q: p)
    assert hundred_draws(lambda dice: speculative_step([0], DRAFT, TARGET, 1, dice)) == [39, 39, 22]


def test_the_proof_finds_a_second_guess_that_is_checked_wrong(monkeypatch):
    """The same mistake in the tree: every guess checked against the target itself."""
    monkeypatch.setattr(v3_tree, "missing", lambda p, q: p)
    draws = hundred_draws(lambda dice: tree_step([0], DRAFT, TARGET, 2, 1, dice)[0])
    assert draws != [30, 30, 40]


def test_a_tree_in_one_call_is_the_same_as_one_call_for_each_path():
    """The mask hides the other branches, and a guess has the place of its depth."""
    model = TinyTransformer(5, seed=3)
    #        text: 0 1    guesses: 2 or 3 after it, then 4 after the 3
    tokens = [0, 1, 2, 3, 4]
    parents = [-1, 0, 1, 1, 3]
    tree = model(tokens, parents)

    for path, place in (([0, 1], 1), ([0, 1, 2], 2), ([0, 1, 3], 3), ([0, 1, 3, 4], 4)):
        alone = model(path)[-1]
        assert tree[place].tolist() == pytest.approx(alone.tolist(), abs=1e-12)


def test_a_guess_does_not_see_its_neighbours():
    sees = ancestors([-1, 0, 0, 2])
    assert sees.tolist() == [
        [True, False, False, False],
        [True, True, False, False],
        [True, False, True, False],
        [True, False, True, True],
    ]


def test_at_temperature_0_all_versions_write_the_same_text():
    """No luck is left, so here the texts are equal word for word."""
    draft = at_temperature(TinyTransformer(6, seed=4), 0)
    target = at_temperature(TinyTransformer(6, seed=5), 0)
    texts = {
        tuple(write(version, [1, 2], draft, target, Dice(seed), length=20).tokens)
        for version in VERSIONS
        for seed in (0, 1)
    }
    assert len(texts) == 1


def test_the_draft_may_have_another_temperature():
    """q only has to be the row that the guess was drawn from. A draft with
    another temperature agrees less often, but the text stays right."""
    warm = at_temperature(TARGET, 0.5)
    chances = chances_with_one_step(
        lambda dice: speculative_step([0], DRAFT, warm, 2, dice), warm, [0], 3
    )
    assert_same(chances, text_chances(warm, [0], 3))


def test_no_guesses_is_v0():
    for seed in range(5):
        v0 = make_step("v0", DRAFT, TARGET, Dice(seed), 0, Costs())
        v1 = make_step("v1", DRAFT, TARGET, Dice(seed), 0, Costs())
        assert v0([0, 1]) == v1([0, 1])
