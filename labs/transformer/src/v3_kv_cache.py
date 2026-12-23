"""v3: the same model with a KV cache.

A word only looks at the words before it. So when a new word comes, nothing
changes for the old ones: their keys and values can be kept, and only the new
word goes through the model. The weights and the answers are those of v2.

What it costs: memory for a whole window from the start, for every text that is
written at the same time. And when the window is full, every word moves to
another place, so everything has to be read again for each new word, as in v2.
"""

import torch

from v0_attention import attention
from v1_transformer_block import check_length
from v2_gpt import only_reading, sample


class Cache:
    """The keys and values of one text, for every block and head."""

    def __init__(self, model):
        c = model.config
        d_k = c.n_embd // c.n_head
        room = (c.n_layer, 1, c.n_head, c.context_length, d_k)
        self.k = model.token_emb.weight.new_zeros(room)
        self.v = model.token_emb.weight.new_zeros(room)
        self.length = 0  # words that are in here. What lies behind them is old

    def add(self, layer, k, v):
        """Keeps those of the new words, and returns those of all words."""
        end = self.length + k.size(2)
        self.k[layer, :, :, self.length:end] = k
        self.v[layer, :, :, self.length:end] = v
        all_k = self.k[layer, :, :, :end]
        all_v = self.v[layer, :, :, :end]
        return all_k, all_v


def read(model, ids, cache):
    """The forward pass of v2, but only for `ids`: the words that are new."""
    start = cache.length
    end = start + ids.size(1)
    check_length(end, model.window)
    places = torch.arange(start, end, device=ids.device)
    x = model.token_emb(ids) + model.pos_emb(places)
    mask = model.mask[start:end, :end]
    for layer, block in enumerate(model.blocks):
        q, k, v = block.attn.split(block.norm1(x))
        k, v = cache.add(layer, k, v)
        seen, _ = attention(q, k, v, mask)
        x = x + block.attn.join(seen)
        x = x + block.mlp(block.norm2(x))
    cache.length = end
    return model.lm_head(model.norm(x))


def generate(model, ids, count, cache, **choice):
    """Writes the same words as v2. The cache is made once and used for every text."""
    with only_reading(model):
        cache.length = 0  # forget the last text
        new = ids[:, -model.window:]
        for _ in range(count):
            logits = read(model, new, cache)
            new = sample(logits[:, -1], **choice)
            ids = torch.cat([ids, new], dim=1)
            if cache.length == model.window:
                cache.length = 0  # full: every word moves to another place
                new = ids[:, -model.window:]
    return ids
