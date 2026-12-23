"""How a model writes an answer: one word at a time, always the most likely one."""

from __future__ import annotations

from collections.abc import Callable

import torch


@torch.no_grad()
def next_words(model, texts: list[list[int]], pad_id: int) -> list[int]:
    """One pass through the model, and the next word for every text.

    The filling is on the left here, so that every text ends in the last
    column. The mask hides it, and the positions start behind it.
    """
    longest = max(len(text) for text in texts)
    filling = [longest - len(text) for text in texts]
    ids = [[pad_id] * empty + text for empty, text in zip(filling, texts)]
    mask = [[0] * empty + [1] * len(text) for empty, text in zip(filling, texts)]

    device = next(model.parameters()).device
    mask = torch.tensor(mask, device=device)
    logits = model(
        input_ids=torch.tensor(ids, device=device),
        attention_mask=mask,
        position_ids=(mask.cumsum(dim=1) - 1).clamp(min=0),
    ).logits
    return logits[:, -1].argmax(dim=-1).tolist()


def write(
    model,
    tokenizer,
    prompt: str,
    max_words: int = 20,
    on_word: Callable[[int], None] | None = None,
) -> str:
    """The answer to one prompt. on_word is called after every word, with the number of words so far."""
    text = list(tokenizer.encode(prompt))
    answer: list[int] = []
    while len(answer) < max_words:
        [word] = next_words(model, [text + answer], tokenizer.pad_token_id)
        if word == tokenizer.eos_token_id:
            break
        answer.append(word)
        if on_word:
            on_word(len(answer))
    return tokenizer.decode(answer)
