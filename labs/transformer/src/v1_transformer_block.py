"""v1: one transformer block, and a place for every word.

  places     a learned vector for "word 0", "word 1" … is added to every word
  heads      several looks at once, each with its own questions
  residual   a block adds to x and never replaces it
  norm       brings the numbers back to one size before each step
  MLP        two layers for each word alone, after the look back

Now it can say who was first: the friend in place 2.

What v1 cannot do: look something up. "tea for ana. milk for ben. who gets milk?"
The last word can find the friends. But all words look at the same time, so the
word "ben" has not looked at his order yet, and nobody can tell him from ana.
It takes a second look, at words that have looked already. v2 stacks blocks.
"""

import torch
import torch.nn as nn
import torch.nn.functional as F

from v0_attention import attention, future


class MultiHeadAttention(nn.Module):
    """Several heads share the width: 4 heads and a width of 32 make d_k = 8."""

    def __init__(self, width, heads, dropout=0.0):
        super().__init__()
        if width % heads:
            raise ValueError(f"a width of {width} cannot be shared by {heads} heads")
        self.heads = heads
        self.dropout = dropout
        self.qkv = nn.Linear(width, 3 * width)
        self.out = nn.Linear(width, width)

    def split(self, x):
        """(texts, words, width) -> q, k and v, each (texts, heads, words, d_k)"""
        texts, words, _ = x.shape
        parts = self.qkv(x).view(texts, words, 3, self.heads, -1)
        q, k, v = parts.permute(2, 0, 3, 1, 4)
        return q, k, v

    def join(self, seen):
        """What the heads saw, side by side again, and mixed by one more table."""
        side_by_side = seen.transpose(1, 2).flatten(2)
        return self.out(side_by_side)

    def forward(self, x, mask):
        q, k, v = self.split(x)
        dropout = self.dropout if self.training else 0.0
        seen, weights = attention(q, k, v, mask, dropout)
        return self.join(seen), weights


class MLP(nn.Module):
    """Every word for itself: four times wider, a bend, and back."""

    def __init__(self, width):
        super().__init__()
        self.grow = nn.Linear(width, 4 * width)
        self.shrink = nn.Linear(4 * width, width)

    def forward(self, x):
        # GPT-2 uses the tanh form of GELU. The test with its weights needs it.
        return self.shrink(F.gelu(self.grow(x), approximate="tanh"))


class Block(nn.Module):
    """Look back, then think. Both only add to x, so x itself passes untouched."""

    def __init__(self, width, heads, dropout=0.0):
        super().__init__()
        self.norm1 = nn.LayerNorm(width)
        self.attn = MultiHeadAttention(width, heads, dropout)
        self.norm2 = nn.LayerNorm(width)
        self.mlp = MLP(width)
        self.drop = nn.Dropout(dropout)

    def forward(self, x, mask):
        seen, weights = self.attn(self.norm1(x), mask)
        x = x + self.drop(seen)
        thought = self.mlp(self.norm2(x))
        x = x + self.drop(thought)
        return x, weights


def check_length(words, window):
    if words > window:
        raise ValueError(f"{words} words do not fit into a window of {window}")


class OneBlock(nn.Module):
    """A model with a single block."""

    def __init__(self, vocab_size, window, width, heads):
        super().__init__()
        self.window = window
        self.token_emb = nn.Embedding(vocab_size, width)
        self.pos_emb = nn.Embedding(window, width)
        self.block = Block(width, heads)
        self.norm = nn.LayerNorm(width)
        self.lm_head = nn.Linear(width, vocab_size, bias=False)

    def forward(self, ids):
        T = ids.size(1)
        check_length(T, self.window)
        places = torch.arange(T, device=ids.device)
        x = self.token_emb(ids) + self.pos_emb(places)
        mask = future(T, ids.device)
        x, weights = self.block(x, mask)
        return self.lm_head(self.norm(x)), [weights]
