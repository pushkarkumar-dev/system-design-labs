"""Examples for the training: a prompt, and the answer the model should give.

The model reads the prompt but does not learn to write it. That is what the
labels are for: -100 means "this word does not count".
"""

from __future__ import annotations

from dataclasses import dataclass

import torch

IGNORE = -100       # PyTorch's cross_entropy leaves these labels out


@dataclass(frozen=True)
class Example:
    prompt: str
    answer: str


@dataclass(frozen=True)
class Row:
    """One example as numbers. ids and labels have the same length."""
    ids: list[int]
    labels: list[int]


def instruction_prompt(instruction: str, input: str = "") -> str:
    """The form that the Alpaca data set made popular.

    Ask the model later in exactly the form it was trained on.
    """
    context = f"### Input:\n{input}\n\n" if input.strip() else ""
    return f"### Instruction:\n{instruction}\n\n{context}### Response:\n"


def to_row(example: Example, tokenizer, max_length: int) -> Row:
    prompt = list(tokenizer.encode(example.prompt))
    answer = list(tokenizer.encode(example.answer, add_special_tokens=False))
    # The end mark is part of the answer. Without it the model never learns to stop.
    answer.append(tokenizer.eos_token_id)

    ids = prompt + answer
    labels = [IGNORE] * len(prompt) + answer
    return Row(ids[:max_length], labels[:max_length])


def to_rows(examples: list[Example], tokenizer, max_length: int = 256) -> list[Row]:
    """Leaves out an example whose prompt already fills max_length: nothing in it would count."""
    rows = [to_row(example, tokenizer, max_length) for example in examples]
    rows = [row for row in rows if words_that_count(torch.tensor([row.labels]))]
    if not rows:
        raise ValueError(f"no example has a word of its answer within {max_length} tokens")
    return rows


def words_that_count(labels: torch.Tensor) -> int:
    """The first word of a text is never guessed: there is nothing before it."""
    return int((labels[:, 1:] != IGNORE).sum())


def make_batch(rows: list[Row], pad_id: int) -> dict[str, torch.Tensor]:
    """Rows of one length. The filling is on the right, and it does not count."""
    longest = max(len(row.ids) for row in rows)

    def fill(numbers: list[int], filling: int) -> list[int]:
        return numbers + [filling] * (longest - len(numbers))

    return {
        "input_ids": torch.tensor([fill(row.ids, pad_id) for row in rows]),
        "attention_mask": torch.tensor([fill([1] * len(row.ids), 0) for row in rows]),
        "labels": torch.tensor([fill(row.labels, IGNORE) for row in rows]),
    }


def get_example_dataset() -> list[Example]:
    """Ten small examples, to try the lab on GPT-2. Real data sets have thousands."""
    return [
        Example(instruction_prompt(instruction, context), answer)
        for instruction, context, answer in [
            ("Explain what a transformer is in one sentence.", "",
             "A transformer is a neural network that uses attention to let every word look at the words before it."),
            ("What is the capital of France?", "",
             "The capital of France is Paris."),
            ("Write a Python function to compute the factorial of n.", "",
             "def factorial(n):\n    if n <= 1:\n        return 1\n    return n * factorial(n - 1)"),
            ("Translate the following English text to Spanish.", "The weather is beautiful today.",
             "El tiempo está hermoso hoy."),
            ("Summarize the following text in one sentence.",
             "LoRA adds two small matrices next to a layer of a frozen model. Only these two are trained.",
             "LoRA trains two small matrices beside a frozen layer instead of the layer itself."),
            ("What does LoRA stand for?", "",
             "LoRA stands for Low-Rank Adaptation."),
            ("Explain the difference between supervised and unsupervised learning.", "",
             "Supervised learning has the right answer for every example, unsupervised learning finds patterns without answers."),
            ("Convert the following decimal number to binary.", "42",
             "42 in binary is 101010."),
            ("What is gradient descent?", "",
             "Gradient descent changes the weights a little at a time in the direction that makes the loss smaller."),
            ("Name one advantage of attention.", "",
             "Every word can look at every earlier word directly."),
        ]
    ]
