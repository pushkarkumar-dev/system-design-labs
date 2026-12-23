"""What does the lost precision do to a real model? Needs torch.

The error of the weights is a number about numbers. Perplexity is about the
text: between how many words does the model hesitate, on average, before it
reads the next one? Lower is better.
"""

import math

import torch

from .schemes import run


def perplexity(model, tokens) -> float:
    """tokens: one row for each piece of text."""
    with torch.inference_mode():
        loss = model(tokens, labels=tokens).loss
    return math.exp(loss)


# The two tables of GPT-2: a row for each word, and a row for each place. Every step
# starts with a row of them and ends with all of them, and four bits ruin them.
TABLES = ("wte", "wpe")


def quantize_model(model, version: str, keep: tuple = TABLES) -> int:
    """Replaces every matrix by its quantized and restored copy.

    Returns the size of the file. What stays in floats: the tables, see above, and
    the vectors (bias, norm), which are 0.1% of GPT-2.
    """
    size = 0
    with torch.no_grad():
        for name, weights in model.named_parameters():
            if weights.ndim < 2 or any(table in name for table in keep):
                size += 4 * weights.numel()
                continue
            result = run(version, weights.cpu().numpy())
            weights.copy_(torch.from_numpy(result.restored).reshape(weights.shape))
            size += result.size
    return size
