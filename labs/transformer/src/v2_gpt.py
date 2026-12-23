"""v2: a GPT. Blocks on top of each other, and a loop that writes text.

The second block looks back with what the first one found, so now the model can
look something up. First "?" learns that milk is asked for, and "ben" learns that
he ordered milk. Then "?" finds ben.

What v2 wastes: for every new word it reads the whole text again, although the
words before it have not changed. v3 remembers them.
"""

import math
from contextlib import contextmanager
from dataclasses import dataclass

import torch
import torch.nn as nn
import torch.nn.functional as F

from v0_attention import future
from v1_transformer_block import Block, check_length


@dataclass
class GPTConfig:
    """The size of a model. These numbers make one with 10.8 million weights."""

    vocab_size: int = 65
    context_length: int = 256
    n_embd: int = 384
    n_head: int = 6
    n_layer: int = 6
    dropout: float = 0.0


class GPT(nn.Module):
    def __init__(self, config):
        super().__init__()
        self.config = config
        self.window = config.context_length
        self.token_emb = nn.Embedding(config.vocab_size, config.n_embd)
        self.pos_emb = nn.Embedding(config.context_length, config.n_embd)
        self.drop = nn.Dropout(config.dropout)
        self.blocks = nn.ModuleList(
            Block(config.n_embd, config.n_head, config.dropout)
            for _ in range(config.n_layer)
        )
        self.norm = nn.LayerNorm(config.n_embd)
        self.lm_head = nn.Linear(config.n_embd, config.vocab_size, bias=False)
        start_small(self)
        # Reading a word and guessing it use the same table (weight tying).
        self.lm_head.weight = self.token_emb.weight
        self.register_buffer("mask", future(self.window), persistent=False)

    def forward(self, ids):
        T = ids.size(1)
        check_length(T, self.window)
        places = torch.arange(T, device=ids.device)
        x = self.token_emb(ids) + self.pos_emb(places)
        x = self.drop(x)
        looks = []
        for block in self.blocks:
            x, weights = block(x, self.mask[:T, :T])
            looks.append(weights)
        return self.lm_head(self.norm(x)), looks


def start_small(model):
    """GPT-2's start: small random numbers, so that at first it is sure of nothing.

    GPT-2 takes 0.02 at a width of 768. A narrower word needs bigger numbers to be
    as long. And a block adds to x twice: after n blocks these 2n random steps are
    sqrt(2n) steps long, so the table that ends a step starts smaller by that much.
    """
    size = 0.02 * math.sqrt(768 / model.config.n_embd)
    adds = 2 * model.config.n_layer
    for name, p in model.named_parameters():
        if name.endswith("bias"):
            nn.init.zeros_(p)
        elif name.endswith(("attn.out.weight", "mlp.shrink.weight")):
            nn.init.normal_(p, std=size / math.sqrt(adds))
        elif p.dim() == 2:
            nn.init.normal_(p, std=size)


@contextmanager
def only_reading(model):
    """No dropout and no gradients in here. Afterwards the model is as it was."""
    was_training = model.training
    model.eval()
    try:
        with torch.no_grad():
            yield
    finally:
        model.train(was_training)


def sample(logits, temperature=1.0, top_k=None, rng=None):
    """Picks one next word for each text. logits is (texts, vocab).

    temperature: 0 always takes the best word, above 1 takes more risks.
    top_k: only the k best words take part.
    """
    if temperature == 0:
        return logits.argmax(dim=-1, keepdim=True)
    vocab = logits.size(-1)
    best, words = logits.topk(min(top_k or vocab, vocab))
    probs = F.softmax(best / temperature, dim=-1)
    pick = torch.multinomial(probs, 1, generator=rng)
    return words.gather(-1, pick)


def generate(model, ids, count, **choice):
    """Writes `count` more words, one after the other.

    choice: temperature, top_k and rng, see sample().
    """
    with only_reading(model):
        for _ in range(count):
            seen = ids[:, -model.window:]
            logits, _ = model(seen)
            new = sample(logits[:, -1], **choice)
            ids = torch.cat([ids, new], dim=1)
    return ids
