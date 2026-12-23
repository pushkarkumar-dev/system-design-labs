"""v0: attention itself."""

import math

import torch
import torch.nn.functional as F

from v0_attention import OneHead, attention, future


def dice(*shape, seed=0):
    return torch.randn(shape, generator=torch.Generator().manual_seed(seed))


def test_an_example_for_pen_and_paper():
    q = torch.tensor([[2.0, 0, 0, 0]])
    k = torch.tensor([[math.log(3), 0, 0, 0], [0, 0, 0, 0]])
    v = torch.tensor([[4.0, 0, 0, 0], [0, 4.0, 0, 0]])
    nothing_hidden = torch.zeros(1, 2, dtype=torch.bool)

    # the scores are 2 ln 3 and 0, divided by sqrt(4): ln 3 and 0
    seen, weights = attention(q, k, v, nothing_hidden)

    assert torch.allclose(weights, torch.tensor([[3 / 4, 1 / 4]]))
    assert torch.allclose(seen, torch.tensor([[3.0, 1.0, 0, 0]]))


def test_the_same_numbers_as_pytorch():
    q, k, v = dice(3, 2, 4, 10, 16)
    mask = future(10)

    seen, weights = attention(q, k, v, mask)

    theirs = F.scaled_dot_product_attention(q, k, v, attn_mask=~mask)
    assert torch.allclose(seen, theirs, atol=1e-6)
    assert seen.shape == (2, 4, 10, 16)
    assert weights.shape == (2, 4, 10, 10)


def test_no_word_sees_a_later_one_and_every_row_adds_up_to_1():
    q, k, v = dice(3, 1, 1, 8, 16)
    _, weights = attention(q, k, v, future(8))
    assert torch.equal(weights, weights.tril())
    assert torch.allclose(weights.sum(-1), torch.ones(1, 1, 8))


def test_the_scores_stay_the_same_size_for_every_d_k():
    """ln(weights) is the score plus a number for the whole row, so it has the same spread."""
    nothing_hidden = torch.zeros(200, 50, dtype=torch.bool)
    for d_k in (4, 64, 1024):
        q, k = dice(200, d_k), dice(50, d_k, seed=1)
        _, weights = attention(q, k, k, nothing_hidden)
        spread = weights.log().std(-1).mean().item()
        assert abs(spread - 1) < 0.15, f"d_k {d_k}: {spread}"


def test_dropout_changes_the_mix_but_not_the_weights_that_are_shown():
    q, k, v = dice(3, 1, 1, 12, 8)
    torch.manual_seed(0)

    one, shown = attention(q, k, v, future(12), dropout=0.5)
    two, shown_again = attention(q, k, v, future(12), dropout=0.5)

    assert not torch.allclose(one, two)
    assert torch.equal(shown, shown_again)
    assert torch.allclose(shown.sum(-1), torch.ones(1, 1, 12))


def test_v0_cannot_see_the_order():
    torch.manual_seed(0)
    model = OneHead(vocab_size=20, width=16)
    words = torch.tensor([[3, 17, 9, 4, 17, 11, 5]])
    mixed = torch.tensor([[11, 4, 17, 3, 9, 17, 5]])  # the last word stays the last

    one, _ = model(words)
    two, _ = model(mixed)

    assert torch.allclose(one[0, -1], two[0, -1], atol=1e-6)
