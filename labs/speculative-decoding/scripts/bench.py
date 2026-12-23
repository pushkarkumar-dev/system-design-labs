"""How many tokens can a real model check in the time it needs for one?

Speculative decoding rests on one claim: a call with six new tokens takes hardly
longer than a call with one. This measures it with GPT-2 (124M weights), whose
text so far is in the KV cache, as in a real server.

    python scripts/bench.py                  about a minute, on the processor
    python scripts/bench.py --device mps     on the GPU of a Mac
    python scripts/bench.py --quick          only to see that it runs

It prints one row for each measurement. Copy them into bench-results.json,
together with the machine and the date.
"""

from __future__ import annotations

import argparse
import json
import statistics
import time

import torch
from transformers import DynamicCache, GPT2LMHeadModel

CONTEXT = 128  # tokens that are in the cache already


def seconds_for_a_call(model, batch: int, new_tokens: int, repeats: int) -> float:
    """The median time of one call with `new_tokens` more tokens for each text."""
    device = model.device
    context = torch.randint(0, 50_000, (batch, CONTEXT), device=device)
    new = torch.randint(0, 50_000, (batch, new_tokens), device=device)
    cache = DynamicCache()
    model(context, past_key_values=cache)

    times = []
    for _ in range(repeats + 1):
        start = time.perf_counter()
        logits = model(new, past_key_values=cache).logits
        logits[0, -1, 0].item()  # waits until a GPU is really done
        times.append(time.perf_counter() - start)
        cache.crop(CONTEXT)  # forget the new tokens again
    return statistics.median(times[1:])  # the first call also warms up


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--quick", action="store_true")
    args = parser.parse_args()

    batches = (1,) if args.quick else (1, 16)
    sizes = (1, 6) if args.quick else (1, 2, 4, 6, 8, 16, 32, 64)
    repeats = 3 if args.quick else 30

    torch.manual_seed(0)
    model = GPT2LMHeadModel.from_pretrained("gpt2").to(args.device).eval()
    with torch.inference_mode():
        for batch in batches:
            one = seconds_for_a_call(model, batch, 1, repeats)
            for new_tokens in sizes:
                seconds = seconds_for_a_call(model, batch, new_tokens, repeats)
                row = {
                    "metric": f"GPT-2, one call, {batch} texts with {new_tokens} new tokens each",
                    "value": f"{1000 * seconds:.2f}",
                    "unit": "ms",
                    "note": f"{seconds / one:.2f} times the call with one new token; "
                    f"median of {repeats}, {args.device}",
                }
                print(json.dumps(row))


if __name__ == "__main__":
    main()
