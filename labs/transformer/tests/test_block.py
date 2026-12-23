"""v1: heads, residuals, norms and places."""

import pytest
import torch
import torch.nn as nn

from v0_attention import future
from v1_transformer_block import Block, MultiHeadAttention, OneBlock


def test_the_heads_work_like_those_of_pytorch():
    torch.manual_seed(0)
    ours = MultiHeadAttention(width=32, heads=4)
    theirs = nn.MultiheadAttention(32, 4, batch_first=True)
    theirs.load_state_dict({
        "in_proj_weight": ours.qkv.weight,
        "in_proj_bias": ours.qkv.bias,
        "out_proj.weight": ours.out.weight,
        "out_proj.bias": ours.out.bias,
    })
    x, mask = torch.randn(2, 9, 32), future(9)

    seen, weights = ours(x, mask)
    their_seen, their_weights = theirs(x, x, x, attn_mask=mask, average_attn_weights=False)

    assert torch.allclose(seen, their_seen, atol=1e-6)
    assert torch.allclose(weights, their_weights, atol=1e-6)


def test_heads_have_to_fit_into_the_width():
    with pytest.raises(ValueError, match="30 cannot be shared by 4 heads"):
        MultiHeadAttention(width=30, heads=4)


def test_a_block_that_adds_nothing_lets_x_pass_untouched():
    torch.manual_seed(0)
    block = Block(width=16, heads=2)
    for last in (block.attn.out, block.mlp.shrink):
        nn.init.zeros_(last.weight)
        nn.init.zeros_(last.bias)
    x = 100 * torch.randn(1, 5, 16)

    after, _ = block(x, future(5))

    assert torch.equal(after, x)


def test_dropout_is_only_there_in_training():
    torch.manual_seed(0)
    block = Block(width=16, heads=2, dropout=0.5)
    x, mask = torch.randn(1, 5, 16), future(5)

    assert not torch.allclose(block(x, mask)[0], block(x, mask)[0])
    block.eval()
    assert torch.equal(block(x, mask)[0], block(x, mask)[0])


def test_attention_dropout_acts_on_its_own():
    """Without the dropout behind the block, and in training: two passes differ."""
    torch.manual_seed(0)
    heads = MultiHeadAttention(width=16, heads=2, dropout=0.5)
    x, mask = torch.randn(1, 5, 16), future(5)
    assert not torch.allclose(heads(x, mask)[0], heads(x, mask)[0])


def test_v1_sees_the_order():
    torch.manual_seed(0)
    model = OneBlock(vocab_size=20, window=8, width=16, heads=2)
    one, _ = model(torch.tensor([[3, 17, 9, 4, 5]]))
    two, _ = model(torch.tensor([[9, 17, 3, 4, 5]]))
    assert not torch.allclose(one[0, -1], two[0, -1], atol=1e-3)


def test_a_text_that_is_too_long_is_an_error_with_a_reason():
    model = OneBlock(vocab_size=20, window=8, width=16, heads=2)
    with pytest.raises(ValueError, match="9 words do not fit into a window of 8"):
        model(torch.zeros(1, 9, dtype=torch.long))
