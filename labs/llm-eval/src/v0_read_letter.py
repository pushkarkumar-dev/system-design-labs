"""v0: let the model write, and look for a letter.

The prompt shows some examples with their answers, then the question:

    Question: What is 15% of 200?
    A. 30
    B. 20
    C. 25
    D. 35
    Answer:

The model goes on writing, and we read the letter in its text.

The problem: a model can know the answer and write it in another way. "It must
be 30" has no letter, so it counts as wrong. The score mixes two things, what
the model knows and how well it keeps to the form.
"""

import re

from .questions import LETTERS, Question

# A letter counts when it stands alone. "A loose wire" is not the letter A.
ALONE = r"([ABCD])(?=\W*$|[.:)*]|,? (?:is|because)\b)"
FORMS = [
    re.compile(r"^\W*" + ALONE),  # B    B. 42    (B)    **B**
    re.compile(r"(?:[Aa]nswer|[Oo]ption|[Cc]hoice|\bis):?\s\W*" + ALONE),  # The answer is B
]


def answers(model, questions, examples):
    """One letter for each question, or None where there is none."""
    letters = []
    for question in questions:
        text = model.write(prompt(examples, question))
        letters.append(read_letter(text))
    return letters


def read_letter(text: str):
    """Better no letter than a wrong one."""
    line = text.strip().split("\n")[0]  # behind it some models invent the next question
    for form in FORMS:
        found = form.search(line)
        if found:
            return found[1]
    return None


def prompt(examples: list[Question], question: Question) -> str:
    blocks = [ask(example) + " " + example.answer for example in examples]
    return "\n\n".join(blocks + [ask(question)])


def ask(question: Question) -> str:
    lines = [f"Question: {question.text}"]
    for letter, choice in zip(LETTERS, question.choices):
        lines.append(f"{letter}. {choice}")
    return "\n".join(lines + ["Answer:"])
