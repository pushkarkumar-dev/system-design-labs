"""v0 and v1: which letter did the model choose?"""

import pytest

from src import v0_read_letter, v1_letter_chances
from src.harness import check
from src.questions import EVERYDAY, LETTERS, MATHS, sums
from src.toy_model import ToyModel, last_question
from src.v0_read_letter import prompt, read_letter

SHEET = sums(1000)


def share_right(version, model, sheet=SHEET):
    letters = version.answers(model, sheet.questions, sheet.examples)
    return sum(check(letters, sheet.questions)) / len(sheet.questions)


@pytest.mark.parametrize(
    "text, letter",
    [
        ("B", "B"),
        (" B\n\nQuestion: What", "B"),
        ("B. 42", "B"),
        ("(B)", "B"),
        ("**B**", "B"),
        ("The answer is B.", "B"),
        ("The answer is (B) because it fits", "B"),
        ("Answer: B", "B"),
        ("Option B is right", "B"),
        ("I think it is B", "B"),
        ("B, because 17 + 25 = 42", "B"),
    ],
)
def test_reads_the_letter(text, letter):
    assert read_letter(text) == letter


@pytest.mark.parametrize(
    "text",
    [
        "A loose wire near the battery",  # an A, but not the letter A
        "The answer depends on the task.",
        "Answer: beginning",
        "a wrong answer",
        "Dogs do that",
        "42",
        "",
        "42\nB. 41",  # the B belongs to the next line, which the model made up
    ],
)
def test_no_letter_is_better_than_a_wrong_one(text):
    assert read_letter(text) is None


def test_the_prompt_shows_the_form_and_ends_with_the_question():
    text = prompt(MATHS.examples[:1], MATHS.questions[0])
    assert text == (
        "Question: What is 9 times 7?\nA. 56\nB. 63\nC. 72\nD. 81\nAnswer: B\n\n"
        "Question: What is 15% of 200?\nA. 30\nB. 20\nC. 25\nD. 35\nAnswer:"
    )


@pytest.mark.parametrize("sheet", [EVERYDAY, MATHS, SHEET])
def test_the_examples_are_not_test_questions(sheet):
    """Or the prompt would give away the answers of other questions."""
    asked = {question.text for question in sheet.questions}
    assert not asked & {example.text for example in sheet.examples}
    assert len(asked) == len(sheet.questions)


@pytest.mark.parametrize("sheet", [EVERYDAY, MATHS, SHEET])
def test_every_letter_is_right_about_as_often(sheet):
    """Or a model that always says B gets points for nothing."""
    for letter in LETTERS:
        share = sum(question.answer == letter for question in sheet.questions) / len(sheet.questions)
        assert 0.19 < share < 0.31
    assert {example.answer for example in EVERYDAY.examples + MATHS.examples} == set(LETTERS)


def test_the_right_choice_is_the_sum():
    for question in SHEET.questions[:100]:
        a, b = [int(word) for word in question.text.split() if word.isdigit()]
        assert int(question.right_choice) == a + b
        assert len(set(question.choices)) == 4


def test_the_toy_model_is_as_good_as_we_say():
    for skill in (0.0, 0.3, 0.72, 1.0):
        model = ToyModel(SHEET.questions, skill, seed=1)
        assert share_right(v1_letter_chances, model) == pytest.approx(skill, abs=0.04)


def test_v0_and_v1_agree_when_the_model_keeps_to_the_form():
    model = ToyModel(SHEET.questions, 0.72, seed=1)
    asked = SHEET.questions, SHEET.examples
    assert v0_read_letter.answers(model, *asked) == v1_letter_chances.answers(model, *asked)


def test_v0_takes_points_away_for_the_wording_and_v1_does_not():
    keeps = ToyModel(SHEET.questions, 0.72, seed=1)
    talks = ToyModel(SHEET.questions, 0.72, seed=1, chatty=0.3)  # it knows the same
    assert share_right(v0_read_letter, talks) < share_right(v0_read_letter, keeps) - 0.15
    assert share_right(v1_letter_chances, talks) == share_right(v1_letter_chances, keeps)


def test_v1_takes_out_the_habit_of_saying_A():
    fair = ToyModel(SHEET.questions, 0.72, seed=1)
    likes_A = ToyModel(SHEET.questions, 0.72, seed=1, likes_A=5)
    assert share_right(v0_read_letter, likes_A) < share_right(v0_read_letter, fair) - 0.1
    assert share_right(v1_letter_chances, likes_A) == share_right(v1_letter_chances, fair)


def test_the_habit_is_asked_with_the_same_examples():
    """The examples cause a part of the habit. An empty prompt would not show it."""
    prompts = []

    class Listens(ToyModel):
        def chances(self, prompt):
            prompts.append(prompt)
            return super().chances(prompt)

    v1_letter_chances.answers(Listens(SHEET.questions, 1, seed=0), SHEET.questions[:1], SHEET.examples)
    habit, question = prompts
    assert last_question(habit) == "N/A"
    before = question.rpartition("Question: ")[0]
    assert before and habit.startswith(before)
