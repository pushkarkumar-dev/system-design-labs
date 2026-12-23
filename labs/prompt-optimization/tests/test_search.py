"""v2 and v3: is the winner good, or was it lucky?"""

import random
from math import comb
from statistics import mean

import pytest

from src.optimizer import VERSIONS, optimize
from src.tickets import TOPICS, Example, shop
from src.toy_llm import toy_llm
from src.v0_instruction import INSTRUCTION, Prompt, score
from src.v1_demos import first_demos
from src.v2_search import best_of, search, winner
from src.v3_honest_search import Limited, OutOfCalls, honest_search

DATA = shop(0)


def knows_everything(prompt):
    """A model that is always right, whatever the prompt is."""
    ticket = prompt.rpartition("Ticket: ")[2].partition("\n")[0]
    return ANSWERS[ticket]


ANSWERS = {example.ticket: example.team for pile in vars(DATA).values() for example in pile}


def right_75_times_out_of_100(prompt):
    """All prompts are equally good for this model. The dice depend on the text."""
    return knows_everything(prompt) if random.Random(prompt).random() < 0.75 else "nobody"


def test_the_search_draws_five_examples_from_the_pool():
    counted = Limited(toy_llm, 1000)
    history = search(counted, DATA.pool, DATA.validation[:5], 10, random.Random(0))
    assert counted.used == 10 * 5
    assert len({trial.prompt for trial in history}) == 10
    for trial in history:
        assert len(set(trial.prompt.demos)) == 5
        assert set(trial.prompt.demos) <= set(DATA.pool)
        assert trial.score == score(toy_llm, trial.prompt, DATA.validation[:5])
    assert winner(history).score == max(trial.score for trial in history)


def test_ten_equal_prompts_have_a_winner_with_99_percent():
    assert best_of(10, 5, 0.75) == pytest.approx(0.987, abs=0.001)
    assert best_of(10, 40, 0.75) == pytest.approx(0.851, abs=0.001)
    assert best_of(1, 5, 0.75) == pytest.approx(0.75)  # no choice, no luck


def test_two_tickets_of_40_are_well_inside_the_luck():
    """The lab page: right in 75 of 100 cases gives 25 to 35 of 40, about 96 times in 100."""
    inside = sum(comb(40, k) * 0.75**k * 0.25 ** (40 - k) for k in range(25, 36))
    assert inside == pytest.approx(0.958, abs=0.001)


def test_five_examples_make_the_prompt_about_three_times_as_long():
    ticket = DATA.hidden[0].ticket
    longer = len(first_demos(DATA.pool).text(ticket)) / len(Prompt().text(ticket))
    assert 3 < longer < 3.6


@pytest.mark.parametrize("examples", [5, 20])
def test_the_formula_is_what_the_code_does(examples):
    """150 searches with a model for which no prompt is better than another."""
    dice = random.Random(0)
    winners = []
    for _ in range(150):
        validation = dice.sample(DATA.hidden, examples)
        history = search(right_75_times_out_of_100, DATA.pool, validation, 10, dice)
        winners.append(winner(history).score)
    assert mean(winners) == pytest.approx(best_of(10, examples, 0.75), abs=0.01)


def test_v2_promises_too_much_and_v3_does_not():
    """The mean of 16 shops, each with its own tickets."""
    says = {version: [] for version in VERSIONS}
    truth = {version: [] for version in VERSIONS}
    for seed in range(16):
        data = shop(seed, hidden=200)
        for version in VERSIONS:
            result = optimize(version, toy_llm, data, seed)
            says[version].append(result.says)
            truth[version].append(result.truth)

    assert mean(truth["v0"]) + 0.05 < mean(truth["v1"]) < mean(truth["v2"]) < mean(truth["v3"])
    assert mean(says["v2"]) > mean(truth["v2"]) + 0.1
    assert mean(says["v3"]) == pytest.approx(mean(truth["v3"]), abs=0.02)


def test_more_trials_make_the_promise_of_v2_bigger_and_not_its_prompt():
    ten, hundred = [], []
    for seed in range(10):
        data = shop(seed, hidden=200)
        ten.append(optimize("v2", toy_llm, data, seed, trials=10))
        hundred.append(optimize("v2", toy_llm, data, seed, trials=100))
    assert mean(r.says for r in hundred) > mean(r.says for r in ten)
    assert mean(r.truth for r in hundred) < mean(r.truth for r in ten) + 0.05


def test_the_limit_stops_the_search_and_finished_trials_stay():
    """An unfinished trial used to count as 0%. Here every trial must have 100%."""
    report = honest_search(
        knows_everything, DATA.pool, DATA.validation, DATA.test, 10, random.Random(0), calls=250
    )
    assert report.trials == 3  # 250 calls: 100 for the test, 3 x 40, and 30 are left over
    assert report.chosen_with == 1.0
    assert report.score == 1.0


def test_the_calls_for_the_test_are_put_aside():
    counted = Limited(toy_llm, 250)
    honest_search(counted, DATA.pool, DATA.validation, DATA.test, 10, random.Random(0), calls=250)
    assert counted.used == 250


def test_too_few_calls_for_one_trial():
    with pytest.raises(ValueError):
        honest_search(toy_llm, DATA.pool, DATA.validation, DATA.test, 10, random.Random(0), calls=139)


def test_v2_loses_everything_at_the_limit():
    with pytest.raises(OutOfCalls):
        optimize("v2", toy_llm, DATA, trials=10, calls=49)


def test_the_winner_is_not_tested_on_tickets_that_chose_it():
    asked = []

    def listens(prompt):
        asked.append(prompt.rpartition("Ticket: ")[2].partition("\n")[0])
        return toy_llm(prompt)

    honest_search(listens, DATA.pool, DATA.validation, DATA.test, 3, random.Random(0))
    chosen_with, tested_with = asked[:120], asked[120:]
    assert set(chosen_with) == {example.ticket for example in DATA.validation}
    assert tested_with == [example.ticket for example in DATA.test]


def test_the_search_can_choose_the_instruction_too():
    vague = "Which team?"
    history = search(toy_llm, DATA.pool, DATA.validation, 30, random.Random(0), (vague, INSTRUCTION))
    assert {trial.prompt.instruction for trial in history} == {vague, INSTRUCTION}
    assert winner(history).prompt.instruction == INSTRUCTION


def test_a_new_rule_makes_the_old_prompt_worse():
    """The problem that stays: the score was honest, for yesterday."""
    result = optimize("v3", toy_llm, DATA, trials=30)
    team, sentences = TOPICS["voucher"]
    vouchers = [Example(sentences[0].format(thing="lamp"), team)]
    assert score(toy_llm, result.prompt, vouchers) == 1.0
    from_tomorrow = [Example(vouchers[0].ticket, "billing")]
    assert score(toy_llm, result.prompt, from_tomorrow) == 0.0


def test_the_same_seed_gives_the_same_prompt():
    assert optimize("v3", toy_llm, DATA, seed=3) == optimize("v3", toy_llm, DATA, seed=3)


def test_an_unknown_version():
    with pytest.raises(ValueError):
        optimize("v9", toy_llm, DATA)


def test_the_simplest_prompt_has_no_examples():
    assert optimize("v0", toy_llm, DATA).prompt == Prompt()
