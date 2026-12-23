"""v3: the cache may change the work, but never the answer."""

import pytest
import torch

import v2_gpt
import v3_kv_cache
from test_gpt import small, words
from v3_kv_cache import Cache, read


def dice():
    return torch.Generator().manual_seed(3)


@pytest.mark.parametrize("prompt", [1, 5, 15, 16, 17, 30])
@pytest.mark.parametrize("count", [1, 4, 40])
def test_v3_writes_what_v2_writes_also_past_the_window(prompt, count):
    model, ids = small(), words(1, prompt)
    slow = v2_gpt.generate(model, ids, count, rng=dice())
    fast = v3_kv_cache.generate(model, ids, count, Cache(model), rng=dice())
    assert torch.equal(slow, fast)


@pytest.mark.parametrize("pieces", [[16], [1] * 16, [5, 1, 1, 7, 2]])
def test_reading_in_pieces_gives_the_same_numbers(pieces):
    model, ids = small().eval(), words(1, 16)
    cache = Cache(model)
    with torch.no_grad():
        whole, _ = model(ids)
        parts = [read(model, part, cache) for part in ids.split(pieces, dim=1)]
    assert torch.allclose(torch.cat(parts, dim=1), whole, atol=1e-5)


def test_the_last_text_leaves_nothing_behind():
    model = small()
    cache = Cache(model)
    v3_kv_cache.generate(model, words(1, 9, seed=7), 5, cache, rng=dice())

    used = v3_kv_cache.generate(model, words(1, 4), 12, cache, rng=dice())
    fresh = v3_kv_cache.generate(model, words(1, 4), 12, Cache(model), rng=dice())

    assert torch.equal(used, fresh)


def test_how_many_words_each_version_reads():
    """A window of 16 words, 4 of them in the prompt."""
    model, reads = small(), []
    model.token_emb.register_forward_hook(lambda _, ids, __: reads.append(ids[0].size(1)))

    v3_kv_cache.generate(model, words(1, 4), 15, Cache(model))
    assert reads == [4] + [1] * 12 + [16, 16]  # then the window is full

    reads.clear()
    v2_gpt.generate(model, words(1, 4), 15)
    assert reads == [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 16, 16]


def test_more_words_than_the_window_are_an_error():
    model = small()
    cache = Cache(model)
    with torch.no_grad():
        read(model, words(1, 10), cache)
        with pytest.raises(ValueError, match="17 words do not fit into a window of 16"):
            read(model, words(1, 7), cache)
