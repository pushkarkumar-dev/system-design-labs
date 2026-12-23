"""The few things that only the real GPT-2 can show. Without it: python -m pytest -m "not gpt2" """

from __future__ import annotations

import pytest
import torch

from src import build, texts
from src.engine import Request
from src.model import Gpt2, load
from src.v1_kv_cache import kv_cache_size_formula

pytestmark = pytest.mark.gpt2


@pytest.fixture(scope="module")
def gpt2():
    return load(slots=256)


def test_the_pass_computes_what_hugging_face_computes(gpt2):
    from transformers import AutoModelForCausalLM

    model, tokenizer = gpt2
    tokens = torch.tensor([tokenizer.encode("The transformer architecture is a new kind of neural network that")])
    with torch.inference_mode():
        theirs = AutoModelForCausalLM.from_pretrained("gpt2").float()(tokens).logits
        x = model.forward(tokens, torch.arange(tokens.shape[1])[None], None, None)
        ours = x @ model.weights["wte.weight"].T
    assert torch.allclose(ours, theirs, atol=2e-3, rtol=0)


def test_one_token_costs_73728_bytes(gpt2):
    model, _ = gpt2
    assert model.bytes_per_slot == kv_cache_size_formula(seq_len=1) == 73_728


def test_all_together_in_a_small_memory_it_writes_what_it_wrote_alone(gpt2):
    """The recorded texts were written one after the other. Here everybody is served at the same time,
    in blocks from all over the memory, and some are sent back in the middle of their text."""
    model, tokenizer = gpt2
    [full_stop] = tokenizer.encode(".")
    recorded = texts.load()
    # 128 slots are about a third of what all these texts need together
    small = Gpt2(model.weights, model.heads, slots=128)
    engine = build(3, small, seats=len(recorded), block=4)
    requests = [Request(t.prompt, texts.LIMIT, stop=frozenset([full_stop])) for t in recorded]
    for request in requests:
        engine.submit(request)
    engine.run()
    assert [r.answer for r in requests] == [t.answer for t in recorded]
    assert engine.preemptions > 0
