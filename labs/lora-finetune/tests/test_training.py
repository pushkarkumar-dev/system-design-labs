"""The examples and the training loop, which all versions share."""

import copy

import pytest
import torch

from src import toy
from src.dataset import IGNORE, Example, make_batch, to_row, to_rows
from src.training import train

TOKENIZER = toy.ToyTokenizer()


def test_only_the_answer_counts():
    row = to_row(Example("where is my order?", "it is on the way."), TOKENIZER, 32)
    assert row.labels[:4] == [IGNORE] * 4
    assert TOKENIZER.decode(row.labels[4:-1]) == "it is on the way."


def test_the_end_mark_is_part_of_the_answer():
    row = to_row(Example("where is my order?", "it is on the way."), TOKENIZER, 32)
    assert row.ids[-1] == row.labels[-1] == TOKENIZER.eos_token_id


def test_filling_does_not_count():
    rows = [to_row(Example("where is my order?", answer), TOKENIZER, 32) for answer in ("yes, until", "it is on the way.")]
    batch = make_batch(rows, pad_id=0)
    assert batch["labels"][0, -3:].tolist() == [IGNORE] * 3
    assert batch["attention_mask"][0, -3:].tolist() == [0] * 3


def test_an_example_that_does_not_fit_is_left_out():
    """Its loss would be 0 / 0."""
    fits = Example("where is my order?", "yes, until")
    too_long = Example("where is my order? " * 3, "yes, until")
    assert len(to_rows([fits, too_long], TOKENIZER, max_length=12)) == 1
    with pytest.raises(ValueError, match="no example"):
        to_rows([too_long], TOKENIZER, max_length=12)


def test_three_small_batches_teach_the_same_as_one_big_batch():
    """The answers have different lengths, so the mean of three means would be something else."""
    rows = toy.rows(toy.HARBOUR)
    big, small = toy.base_model(), toy.base_model()
    train(big, rows, steps=5, lr=0.02, batch_size=3)
    train(small, rows, steps=5, lr=0.02, batch_size=1, accumulate=3)
    torch.testing.assert_close(small.W.weight, big.W.weight, atol=1e-5, rtol=0)


def test_every_step_is_in_the_history():
    model = toy.base_model()
    run = train(model, toy.rows(toy.HARBOUR), steps=7, lr=0.02, batch_size=2)
    assert len(run.losses) == 7


def test_the_same_seed_gives_the_same_weights():
    rows = toy.rows(toy.HARBOUR)
    first, second = toy.base_model(), toy.base_model()
    for model in (first, second):
        train(model, rows, steps=5, lr=0.02, batch_size=1, seed=3)
    assert torch.equal(first.W.weight, second.W.weight)


def test_a_model_that_is_frozen_cannot_be_trained():
    model = copy.deepcopy(toy.base_model())
    model.W.weight.requires_grad = False
    with pytest.raises(ValueError, match="no weight"):
        train(model, toy.rows(toy.HARBOUR), steps=1, lr=0.02)
