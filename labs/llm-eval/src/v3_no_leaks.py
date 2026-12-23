"""v3: throw out the questions that the model has read before.

Test questions are copied to forums, and the next model is trained on the forum.
Then it does not need to know anything, it only has to remember.

13 words in a row are hardly ever the same by accident. So a question goes out
when any 13 words of it are in the training text. A shorter question goes out
when all of it is there. Capital letters and punctuation don't count.

It must go out for BOTH models. Otherwise they answer different questions, and
cannot be compared one by one.

The problem that stays: this finds the same words, not the same question. Said
in other words it slips through. And you need the training text, which most
models don't show.

The 13 words are the rule of the GPT-3 paper (arXiv 2005.14165, appendix C). That
rewording gets past it: Yang et al. (arXiv 2311.04850).
"""

import re

RUN = 13


def remove_leaked(questions, documents):
    """The questions that the training text does not contain."""
    index = {}
    clean = []
    for question in questions:
        words = split(question.text)
        size = min(RUN, len(words))
        if size not in index:
            index[size] = all_runs(documents, size)
        if index[size].isdisjoint(runs(words, size)):
            clean.append(question)
    return clean


def split(text: str) -> list[str]:
    return re.findall(r"\w+", text.lower())


def runs(words, size):
    """Every `size` words that stand in a row."""
    return {tuple(words[i : i + size]) for i in range(len(words) - size + 1)}


def all_runs(documents, size):
    found = set()
    for document in documents:
        found |= runs(split(document), size)
    return found
