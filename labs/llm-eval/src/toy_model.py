"""Models whose real quality we know.

Nobody knows how good a real model is, that is why we test it. To find out
whether the TEST is right, we need models that are exactly as good as we say.

A harness needs two things from a model, and `Gpt2` in gpt2.py has the same two:

    write(prompt)      the text that it would write next
    chances(prompt)    how likely each letter is as the next token
"""

from __future__ import annotations

import random

from .questions import LETTERS, Question


class ToyModel:
    """Gives the right answer to a share of `skill` of all questions.

    chatty   in this share of its answers it names the choice, not the letter
    likes_A  how many times it prefers the letter A, whatever the question is
    seen     questions from its training text. It knows those by heart.
    """

    def __init__(self, questions, skill: float, seed: int, chatty=0.0, likes_A=1.0, seen=()):
        self.sheet = {question.text: question for question in questions}
        self.skill = skill
        self.seed = seed
        self.chatty = chatty
        self.likes_A = likes_A
        self.seen = {question.text for question in seen}

    def chances(self, prompt: str) -> dict[str, float]:
        question = self.sheet.get(last_question(prompt))
        if question is None:  # nothing it could know: only its habits are left
            chances = dict.fromkeys(LETTERS, 0.25)
        else:
            chances = self._thinks(question)
        chances["A"] *= self.likes_A
        whole = sum(chances.values())
        return {letter: chance / whole for letter, chance in chances.items()}

    def write(self, prompt: str) -> str:
        chances = self.chances(prompt)
        letter = max(chances, key=chances.get)
        question = self.sheet.get(last_question(prompt))
        if question is None:
            return letter
        dice = self._dice(question, "style")
        choice = question.choices[LETTERS.index(letter)]
        if dice.random() < self.chatty:
            return dice.choice([f"{choice}, I am quite sure.", f"Let me think. It must be {choice}"])
        return dice.choice([letter, f"{letter}. {choice}", f"({letter})", f"The answer is {letter}."])

    def _thinks(self, question: Question) -> dict[str, float]:
        """The same question always gets the same answer."""
        dice = self._dice(question, "answer")
        # Some questions are hard for every model. So half of the time the luck
        # comes from the question, and two models often fail at the same ones.
        hard = random.Random(question.text).random()
        luck = hard if dice.random() < 0.5 else dice.random()
        if luck < self.skill or question.text in self.seen:
            thinks = question.answer
        else:
            thinks = dice.choice([letter for letter in LETTERS if letter != question.answer])
        sure = dice.uniform(0.3, 0.9)
        return {letter: sure if letter == thinks else (1 - sure) / 3 for letter in LETTERS}

    def _dice(self, question, purpose) -> random.Random:
        return random.Random(f"{self.seed} {purpose} {question.text}")


def last_question(prompt: str) -> str:
    """The question that is still open: the text behind the last "Question:"."""
    return prompt.rpartition("Question: ")[2].split("\n")[0]


def training_text(questions, in_other_words: bool = False) -> list[str]:
    """What a crawler finds when somebody has posted the questions in a forum."""
    documents = []
    for question in questions:
        text = question.in_other_words if in_other_words else question.text
        documents.append(f"Hello, who can help? {text.upper()} I think it is {question.right_choice}!")
    return documents
