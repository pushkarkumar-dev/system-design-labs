"""v1: still one after the other, but what has been read stays in the memory.

For every token the model works out two lists of numbers in each layer, a key (K) and a
value (V). Later tokens look back at them. They never change, because a token only looks
at what stands before it. So v1 keeps them: this is the KV cache.

    first pass    the whole prompt goes in        called prefill
    after that    only the newest token goes in   called decode

What is still wrong: the model could read many texts in one pass, and it reads one.
Everybody else stands in the queue until the one in front has the last word.
"""

from __future__ import annotations

from . import v0_naive
from .engine import Request, Row


class Engine(v0_naive.Engine):
    def plan(self) -> list[Request]:
        requests = super().plan()
        for request in requests:
            request.slots = range(self.model.slots)  # alone, so it has all of the memory
        return requests

    def read(self, requests: list[Request]) -> list[Row]:
        """Only what the model has not read yet goes in."""
        rows = []
        for request in requests:
            new = request.text[request.cached :]
            rows.append(Row(request, new))
        tokens = self.forward(rows)
        for request, new in rows:
            request.cached += len(new)
        self.hand_out(rows, tokens)
        return rows


def kv_cache_size_formula(
    n_layers: int = 12,
    n_heads: int = 12,
    d_head: int = 64,
    seq_len: int = 1024,
    bytes_per_element: int = 4,
    n_kv_heads: int | None = None,
) -> int:
    """Bytes of KV cache for one text of `seq_len` tokens. The defaults are GPT-2 in float32.

    n_kv_heads counts the heads whose K and V are kept. In GPT-2 that is every head. Newer
    models let several heads share one K and V (grouped-query attention), and then only the
    shared ones count:

        GPT-2,       1,024 tokens, float32    2 * 12 * 12 *  64 * 1024 * 4 =  75,497,472
        Llama 3 70B, 1,024 tokens, bfloat16   2 * 80 *  8 * 128 * 1024 * 2 = 335,544,320

    Llama 3 70B has 64 heads, but only 8 for K and V. With 64 the result would be 8 times
    too high.
    """
    kv_heads = n_heads if n_kv_heads is None else n_kv_heads
    per_token = 2 * n_layers * kv_heads * d_head * bytes_per_element
    return per_token * seq_len
