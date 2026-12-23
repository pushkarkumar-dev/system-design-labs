"""v0 and v1: what stands in the prompt, and what it changes."""

import pytest

from src.tickets import TOPICS, Example, shop, tickets
from src.toy_llm import toy_llm
from src.v0_instruction import INSTRUCTION, Prompt, answer, score
from src.v1_demos import first_demos

DATA = shop(0)
USUAL = ("invoice", "parcel", "password", "exchange")
RULES = ("refund", "address", "voucher", "customs")


def about(topic, number=0):
    team, sentences = TOPICS[topic]
    return Example(f"Order {number}: " + sentences[number % 2].format(thing="lamp"), team)


def test_the_prompt_word_for_word():
    prompt = Prompt("Which team?", (Example("My lamp is late.", "shipping"),))
    assert prompt.text("Where is my tent?") == (
        "Which team?\n\nTicket: My lamp is late.\nTeam: shipping\n\nTicket: Where is my tent?\nTeam:"
    )


@pytest.mark.parametrize("text, team", [(" billing", "billing"), ("Billing.\n\nTicket: next", "billing"), ("", "")])
def test_the_first_word_is_the_answer(text, team):
    assert answer(lambda prompt: text, Prompt(), "x") == team


def test_v0_knows_what_everybody_knows_and_not_the_rules_of_the_shop():
    assert score(toy_llm, Prompt(), [about(topic) for topic in USUAL]) == 1.0
    assert score(toy_llm, Prompt(), [about(topic) for topic in RULES]) == 0.0


@pytest.mark.parametrize("rule", RULES)
def test_one_example_teaches_one_rule(rule):
    other_ticket = about(rule, number=1)
    assert score(toy_llm, Prompt(), [other_ticket]) == 0.0
    assert score(toy_llm, Prompt(demos=(about(rule),)), [other_ticket]) == 1.0


def test_the_right_four_examples_beat_the_first_five():
    by_hand = Prompt(demos=tuple(about(rule) for rule in RULES))
    assert score(toy_llm, by_hand, DATA.hidden) > score(toy_llm, first_demos(DATA.pool), DATA.hidden) + 0.2


def test_v1_takes_the_first_five():
    assert first_demos(DATA.pool).demos == tuple(DATA.pool[:5])
    assert first_demos(DATA.pool).instruction == INSTRUCTION


def test_without_the_names_of_the_teams_the_model_uses_its_own():
    """Right in its own words is still wrong. An example shows the name too."""
    vague = "Which team takes care of this ticket?"
    invoice = about("invoice")
    assert answer(toy_llm, Prompt(vague), invoice.ticket) == "payments"
    assert answer(toy_llm, Prompt(vague, (about("invoice", 1),)), invoice.ticket) == "billing"


def test_a_call_that_fails_is_not_a_wrong_answer():
    def broken(prompt):
        raise ConnectionError("no network")

    with pytest.raises(ConnectionError):
        score(broken, Prompt(), DATA.validation)


def test_no_ticket_is_in_two_piles():
    piles = [DATA.pool, DATA.validation, DATA.test, DATA.hidden]
    every = [example.ticket for pile in piles for example in pile]
    assert [len(pile) for pile in piles] == [20, 40, 100, 1000]
    assert len(set(every)) == len(every)


def test_all_topics_come_up_about_as_often():
    teams = [example.team for example in tickets(4000, seed=1)]
    for team in set(teams):
        assert teams.count(team) / len(teams) == pytest.approx(0.25, abs=0.03)
