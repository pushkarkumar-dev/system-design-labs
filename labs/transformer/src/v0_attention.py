"""v0: attention, and nothing else.

Every word asks a question (its query). Every word also wears a label (its key)
and carries something to say (its value). The better a question fits a label,
the more of that value is taken over.

What v0 cannot do: it has no idea of order. "tea for ana. milk for ben." and
"tea for ben. milk for ana." are the same heap of words to it. So "first was"
goes on with the same name after both. v1 gives every word a place.
"""

import math

import torch
import torch.nn as nn
import torch.nn.functional as F


def attention(q, k, v, mask, dropout=0.0):
    """One look back: a mix of the values, and the weights that made it.

    q is (..., words that ask, d_k). k and v are (..., words that answer, d_k).
    mask is True where a word must not look.
    """
    d_k = q.size(-1)
    scores = q @ k.transpose(-2, -1)
    # A score is a sum of d_k products, so its spread grows with sqrt(d_k). With
    # big scores softmax picks one word, and the others learn nothing any more.
    scores = scores / math.sqrt(d_k)
    scores = scores.masked_fill(mask, -math.inf)
    weights = F.softmax(scores, dim=-1)
    # Dropout belongs between the softmax and the mix. The weights that go back
    # to the caller are the whole ones: they are there to be looked at.
    kept = F.dropout(weights, dropout)
    return kept @ v, weights


def future(length, device=None):
    """The mask: True where a word would look at a word that comes after it."""
    every_pair = torch.ones(length, length, dtype=torch.bool, device=device)
    return every_pair.triu(diagonal=1)


class OneHead(nn.Module):
    """The smallest model that can look back: one head, then a guess."""

    window = 1_000_000  # it knows no places, so a text can be as long as you like

    def __init__(self, vocab_size, width):
        super().__init__()
        self.token_emb = nn.Embedding(vocab_size, width)
        self.query = nn.Linear(width, width, bias=False)
        self.key = nn.Linear(width, width, bias=False)
        self.value = nn.Linear(width, width, bias=False)
        self.lm_head = nn.Linear(width, vocab_size, bias=False)

    def forward(self, ids):
        """ids: (texts, words).

        Returns a score for every possible next word, (texts, words, vocab), and
        for each block who looked where: [(texts, heads, words, words)].
        """
        x = self.token_emb(ids)
        q = self.query(x)
        k = self.key(x)
        v = self.value(x)
        mask = future(ids.size(1), ids.device)
        seen, weights = attention(q, k, v, mask)
        return self.lm_head(seen), [weights.unsqueeze(1)]
