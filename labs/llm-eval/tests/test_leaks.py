"""v3: questions that were in the training text."""

import pytest

from src.questions import EVERYDAY, MATHS, Question, sums
from src.toy_model import training_text
from src.v3_no_leaks import remove_leaked

SHEET = sums(400)


def question(text):
    return Question(text, ("1", "2", "3", "4"), "A")


def test_leaked_questions_go_out_and_all_others_stay():
    leaked = SHEET.questions[:100]
    clean = remove_leaked(SHEET.questions, training_text(leaked))
    assert clean == SHEET.questions[100:]


def test_nothing_was_leaked():
    asked = {q.text for q in SHEET.questions}
    not_asked = [q for q in sums(400, seed=5).questions if q.text not in asked]
    assert remove_leaked(SHEET.questions, training_text(not_asked)) == SHEET.questions


@pytest.mark.parametrize(
    "document",
    [
        "Quiz night! What is the capital of France? Paris.",
        "what is the CAPITAL of france",
        "He asked: 'What is the capital of France?', and nobody knew.",
    ],
)
def test_a_short_question_must_be_there_as_a_whole(document):
    capital = question("What is the capital of France?")
    assert remove_leaked([capital], [document]) == []
    assert remove_leaked([capital], ["What is the capital of Norway?"]) == [capital]


def test_the_question_is_enough_the_choices_need_not_be_there():
    area = MATHS.questions[2]
    text = f"Exercise 4: {area.text} The result is 40, because 8 times 5 is 40."
    assert remove_leaked([area], [text]) == []


def test_13_words_of_a_long_question_are_enough():
    words = [f"word{i}" for i in range(40)]
    long = question(" ".join(words))
    assert remove_leaked([long], [" ".join(words[20:33])]) == []
    assert remove_leaked([long], [" ".join(words[20:32])]) == [long]


def test_12_words_in_a_row_can_be_chance():
    a = question("The report says that a box on the table in the hall holds seven keys. How many?")
    b = "The report says that a box on the table in the garden holds nothing."
    assert remove_leaked([a], [b]) == [a]


def test_other_words_slip_through():
    """The problem that stays."""
    leaked = SHEET.questions[:100]
    documents = training_text(leaked, in_other_words=True)
    assert remove_leaked(SHEET.questions, documents) == SHEET.questions


def test_the_sheets_written_by_hand():
    questions = EVERYDAY.questions + MATHS.questions
    assert remove_leaked(questions, training_text(questions)) == []
    assert remove_leaked(questions, []) == questions
