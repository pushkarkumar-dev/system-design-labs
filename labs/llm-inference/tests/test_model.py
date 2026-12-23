"""The model with random numbers instead of weights. It writes nonsense, but it computes all that the
real one computes, and in float64 two ways to the same number agree to the last digits."""

from __future__ import annotations

import pytest
import torch

from src import bench, build
from src.engine import Request, Row
from src.model import Gpt2, pick
from src.v1_kv_cache import kv_cache_size_formula

HEADS, WIDTH, LAYERS, CONTEXT, WORDS = 4, 32, 3, 64, 101


class Watched(Gpt2):
    """Keeps the numbers from which the next token is picked, to compare more than the winner."""

    def forward(self, *inputs):
        self.seen = super().forward(*inputs)
        return self.seen


def tiny(slots: int = 64) -> Watched:
    dice = torch.Generator().manual_seed(0)

    def numbers(*shape):
        return torch.randn(*shape, generator=dice, dtype=torch.float64) * 0.3

    weights = {
        "wte.weight": numbers(WORDS, WIDTH),
        "wpe.weight": numbers(CONTEXT, WIDTH),
        "ln_f.weight": 1 + numbers(WIDTH),
        "ln_f.bias": numbers(WIDTH),
    }
    for i in range(LAYERS):
        for name, wide in (("attn.c_attn", 3 * WIDTH), ("attn.c_proj", WIDTH), ("mlp.c_fc", 4 * WIDTH)):
            weights[f"h.{i}.{name}.weight"] = numbers(WIDTH, wide)
            weights[f"h.{i}.{name}.bias"] = numbers(wide)
        weights[f"h.{i}.mlp.c_proj.weight"] = numbers(4 * WIDTH, WIDTH)
        weights[f"h.{i}.mlp.c_proj.bias"] = numbers(WIDTH)
        for name in ("ln_1", "ln_2"):
            weights[f"h.{i}.{name}.weight"] = 1 + numbers(WIDTH)
            weights[f"h.{i}.{name}.bias"] = numbers(WIDTH)
    return Watched(weights, HEADS, slots)


def ask(sizes, temperature=0.0):
    """Prompts of the given lengths, with random tokens."""
    dice = torch.Generator().manual_seed(1)
    return [
        Request(torch.randint(WORDS, (p,), generator=dice).tolist(), a, temperature=temperature, seed=i)
        for i, (p, a) in enumerate(sizes)
    ]


def write(version, sizes, temperature=0.0, **options):
    requests = ask(sizes, temperature)
    engine = build(version, tiny(options.pop("slots", 64)), **options)
    for request in requests:
        engine.submit(request)
    engine.run()
    return [r.answer for r in requests], engine


SIZES = [(3, 9), (11, 4), (1, 12), (7, 7), (2, 2), (5, 10)]


@pytest.mark.parametrize("temperature", [0.0, 1.0])
def test_all_versions_write_the_same(temperature):
    """Alone or together, with memory in one piece or in blocks: nobody can see it in the text."""
    alone, _ = write(0, SIZES, temperature)
    assert write(1, SIZES, temperature)[0] == alone
    assert write(2, SIZES, temperature, seats=3)[0] == alone
    assert write(3, SIZES, temperature, seats=3, block=4)[0] == alone


def test_a_request_that_was_sent_back_writes_the_same():
    alone, _ = write(0, SIZES, 1.0)
    answers, engine = write(3, SIZES, 1.0, seats=5, block=2, slots=20)
    assert engine.preemptions > 0
    assert answers == alone


def numbers_behind(model, rows):
    model.read(rows)
    return [model.seen[i, len(new) - 1] for i, (_, new) in enumerate(rows)]


def test_it_does_not_matter_where_the_slots_are():
    """The same text in one piece, and in slots from all over the memory in a wild order."""
    [request] = ask([(9, 1)])
    model = tiny()
    [whole] = numbers_behind(model, [Row(request, request.prompt)])
    for order in (range(9), range(40, 49), torch.randperm(64)[:9].tolist()):
        model = tiny()
        request.slots, request.cached = order, 0
        numbers_behind(model, [Row(request, request.prompt[:6])])
        request.cached = 6
        [rest] = numbers_behind(model, [Row(request, request.prompt[6:])])
        assert torch.allclose(rest, whole, atol=1e-10, rtol=0)


def test_nobody_looks_at_the_filling():
    """Short rows are filled up. Whatever the bin holds, the result is the same."""
    short, long = ask([(2, 1), (9, 1)])
    short.slots, long.slots = range(0, 2), range(2, 11)
    rows = [Row(short, short.prompt), Row(long, long.prompt)]
    model = tiny()
    before = numbers_behind(model, rows)
    model.memory[:, :, model.slots] = 1000.0
    after = numbers_behind(model, rows)
    short.slots = []
    [alone] = numbers_behind(model, [Row(short, short.prompt)])
    assert torch.equal(before[0], after[0]) and torch.equal(before[1], after[1])
    assert torch.allclose(before[0], alone, atol=1e-10, rtol=0)


def test_one_token_costs_what_the_formula_says():
    assert tiny().bytes_per_slot == kv_cache_size_formula(LAYERS, HEADS, WIDTH // HEADS, 1, 8)


def test_the_formula():
    assert kv_cache_size_formula() == 75_497_472  # GPT-2, 1,024 tokens, float32
    llama_3_70b = dict(n_layers=80, n_heads=64, d_head=128, bytes_per_element=2)
    assert kv_cache_size_formula(**llama_3_70b, n_kv_heads=8) == 335_544_320
    assert kv_cache_size_formula(**llama_3_70b) == 8 * 335_544_320  # the mistake with 64 heads


def test_pick():
    """The dice show a number from 0 to 1, and every token has its piece of that line."""
    logits = torch.tensor([0.1, 0.2, 0.7]).log()
    request = Request([1], temperature=1.0)
    for shown, token in ((0.05, 0), (0.25, 1), (0.35, 2), (0.999999999, 2)):
        request.dice.random = lambda: shown
        assert pick(logits, request) == token
    request.temperature = 0.0
    assert pick(logits, request) == 2


def test_the_benchmark_runs_and_measures_the_right_thing():
    model = tiny()
    size = dict(people=8, longest_prompt=16, limit=16, seats=4)
    passes = [bench.rush(version, model, **size)["passes"] for version in range(4)]
    assert passes[0] == passes[1] > passes[2] > passes[3]
    rows = bench.measure(model, lengths=(4, 60), **size)
    assert rows[0]["value"] == f"{64 * model.bytes_per_slot / 1e6:.1f}"
    assert len(rows) == 1 + 2 * 2 + 4 * 3
    assert all(float(row["value"]) >= 0 and row["metric"] and row["unit"] for row in rows)
