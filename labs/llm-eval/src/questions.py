"""Questions with four choices.

Two sheets are written by hand, ten questions each. That is enough to see how a
harness works, and far too little to compare two models. For that there is
`sums`, which makes as many different questions as you like.

The examples that go into the prompt are never test questions. Otherwise the
prompt would contain the answers of other questions of the same test.
"""

from __future__ import annotations

import random
from dataclasses import dataclass

LETTERS = "ABCD"


@dataclass(frozen=True)
class Question:
    text: str
    choices: tuple[str, ...]
    answer: str  # the letter of the right choice
    in_other_words: str = ""  # the same question, said differently

    @property
    def right_choice(self) -> str:
        return self.choices[LETTERS.index(self.answer)]


@dataclass(frozen=True)
class Sheet:
    questions: list[Question]
    examples: list[Question]


# --- Everyday situations, in the style of HellaSwag, made up for this lab -----

EVERYDAY = Sheet(
    questions=[
        Question(
            "She poured water into the pot and placed it on the stove. She then",
            ("turned on the burner and waited for the water to boil.", "placed the pot in the refrigerator.",
             "filled the pot with sand.", "put the pot on the floor."),
            "A",
        ),
        Question(
            "He laced up his running shoes and stepped outside. He then",
            ("sat down on the couch.", "began jogging down the street.", "took off his shoes.", "cooked breakfast."),
            "B",
        ),
        Question(
            "The teacher wrote the problem on the blackboard. The students",
            ("left the classroom.", "started talking loudly.", "took out their notebooks and began working.",
             "fell asleep."),
            "C",
        ),
        Question(
            "The mechanic lifted the hood of the car and inspected the engine. He noticed",
            ("that the engine was painted red.", "that the seats were comfortable.", "a sandwich on the engine.",
             "a loose wire near the battery."),
            "D",
        ),
        Question(
            "After mixing the ingredients together, she placed the dough in a pan. She then",
            ("put the pan in the oven to bake.", "poured the dough down the drain.", "washed the car.",
             "threw the pan away."),
            "A",
        ),
        Question(
            "The dog saw the ball rolling across the yard. It immediately",
            ("fell asleep.", "chased after the ball.", "climbed a tree.", "opened the door."),
            "B",
        ),
        Question(
            "He opened the book to the first page and began reading. After a few hours, he",
            ("had forgotten how to read.", "had painted the house.", "had read several chapters.",
             "had cooked dinner for the book."),
            "C",
        ),
        Question(
            "She noticed the plant's leaves were turning yellow. She decided to",
            ("paint the leaves green.", "read it a story.", "move the plant to a dark cupboard.",
             "water it more often."),
            "D",
        ),
        Question(
            "The programmer found a bug in the code. She",
            ("bought a new chair.", "deleted the whole project.", "looked for the cause and fixed it.",
             "turned off the lights."),
            "C",
        ),
        Question(
            "The athlete reached the finish line before everybody else. She",
            ("started the race.", "raised her arms and smiled.", "looked for the start.", "went back to sleep."),
            "B",
        ),
    ],
    examples=[
        Question(
            "It started to rain, and he had no umbrella. He",
            ("watered the garden.", "opened all windows.", "looked for a roof to wait under.", "put on sunglasses."),
            "C",
        ),
        Question(
            "The phone rang in the middle of the night. She",
            ("answered it with a sleepy voice.", "ate the phone.", "went swimming.", "planted a tree."),
            "A",
        ),
        Question(
            "The train was about to leave. The last passengers",
            ("sat down on the tracks.", "began to cook.", "painted the train.", "hurried through the doors."),
            "D",
        ),
        Question(
            "He dropped his glass on the kitchen floor. He",
            ("drank from it.", "swept up the pieces.", "went to the airport.", "framed the floor."),
            "B",
        ),
    ],
)

# --- School maths, in the style of MMLU, made up for this lab ------------------

MATHS = Sheet(
    questions=[
        Question("What is 15% of 200?", ("30", "20", "25", "35"), "A"),
        Question("If x + 7 = 12, what is x?", ("3", "4", "6", "5"), "D"),
        Question("What is the area of a rectangle with length 8 and width 5?", ("13", "26", "40", "80"), "C"),
        Question("What is 2^10?", ("512", "1024", "2048", "4096"), "B"),
        Question(
            "What is the sum of the angles in a triangle?",
            ("90 degrees", "180 degrees", "270 degrees", "360 degrees"),
            "B",
        ),
        Question(
            "If a train travels 60 miles an hour for 2.5 hours, how far does it go?",
            ("100 miles", "120 miles", "180 miles", "150 miles"),
            "D",
        ),
        Question("What is the logarithm of 1000 to base 10?", ("3", "2", "4", "10"), "A"),
        Question("What is 7 factorial (7!)?", ("2520", "720", "40320", "5040"), "D"),
        Question("What is the derivative of x^3?", ("x^2", "2x^2", "3x^2", "3x"), "C"),
        Question("How many prime numbers are less than 20?", ("8", "6", "7", "9"), "A"),
    ],
    examples=[
        Question("What is 9 times 7?", ("56", "63", "72", "81"), "B"),
        Question("What is a quarter of 100?", ("20", "30", "50", "25"), "D"),
        Question("If y - 3 = 8, what is y?", ("11", "5", "10", "24"), "A"),
        Question("How many sides does a hexagon have?", ("5", "8", "6", "7"), "C"),
    ],
)

# --- As many questions as you like ---------------------------------------------

# Two ways to say the same. In the first one every run of 13 words contains both
# numbers, so two different questions never share such a run (see v3).
STORIES = [
    (
        "A box holds {a} red and {b} blue marbles. How many marbles are in the box?",
        "There are {b} blue marbles and {a} red ones in one box. What is the total?",
    ),
    (
        "A bus carries {a} people and {b} more get on. How many people is that now?",
        "{b} passengers join {a} others who are already on a bus. How many does it carry then?",
    ),
    (
        "A farmer picks {a} apples on Monday and {b} on Tuesday. How many is that?",
        "On Tuesday a farmer brings home {b} apples, the day before it was {a}. What is the sum?",
    ),
    (
        "A shelf has {a} books about birds and {b} about fish. How many books is that?",
        "{b} fish books share a shelf with {a} bird books. How many are there together?",
    ),
]


def sums(count: int, seed: int = 0) -> Sheet:
    """Little sums, all different, up to 30,976 of them."""
    dice = random.Random(seed)
    every = [(story, a, b) for story in STORIES for a in range(11, 99) for b in range(11, 99)]
    questions = [_sum(*one, dice) for one in dice.sample(every, count)]
    examples = [_sum(story, a, b, dice) for story, a, b in zip(STORIES, (9, 7, 10, 6), (8, 10, 5, 9))]
    return Sheet(questions, examples)


def _sum(story, a, b, dice) -> Question:
    right = a + b
    near = dice.sample([right - 10, right - 2, right - 1, right + 1, right + 2, right + 10], 3)
    choices = near + [right]
    dice.shuffle(choices)
    text, other = (words.format(a=a, b=b) for words in story)
    return Question(text, tuple(map(str, choices)), LETTERS[choices.index(right)], other)
