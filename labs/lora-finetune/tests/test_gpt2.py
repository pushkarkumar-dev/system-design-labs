"""The same code on GPT-2's architecture: tiny and random, so nothing is downloaded.

GPT-2 is worth its own tests. Its layers are not nn.Linear but Conv1D, whose
weight lies on its side, and query, key and value are one layer: c_attn.
"""

import copy

import pytest
import torch

from src import v1_lora
from src.dataset import Example, get_example_dataset, to_rows
from src.generation import write
from src.training import train
from src.v2_swap import AdapterServer
from src.v3_batch import BatchServer

transformers = pytest.importorskip("transformers")

WIDTH = 32
LAYERS = 2


class Letters:
    """One number for every letter."""
    pad_token_id = 0
    eos_token_id = 1

    def encode(self, text, add_special_tokens=True):
        return [min(ord(letter), 255) for letter in text]

    def decode(self, ids, skip_special_tokens=True):
        return "".join(chr(i) for i in ids)


@pytest.fixture(scope="module")
def base():
    torch.manual_seed(0)
    config = transformers.GPT2Config(vocab_size=256, n_embd=WIDTH, n_layer=LAYERS, n_head=2, n_positions=64)
    return transformers.GPT2LMHeadModel(config).eval()


@pytest.fixture(scope="module")
def adapters(base):
    voices = {"one": "abcd", "two": "zyxwvu"}
    return {
        customer: v1_lora.finetune(
            base, to_rows([Example("say", answer)], Letters(), 64), ["c_attn"], rank=4, steps=30, lr=0.02,
        )[0]
        for customer, answer in voices.items()
    }


def test_strips_find_the_layers_of_gpt2(base):
    model = v1_lora.inject_lora(copy.deepcopy(base), ["c_attn"], rank=4)
    assert list(v1_lora.lora_layers(model)) == ["transformer.h.0.attn.c_attn", "transformer.h.1.attn.c_attn"]
    counted = v1_lora.count_trainable_params(model)["trainable"]
    assert counted == LAYERS * 4 * (WIDTH + 3 * WIDTH)
    assert counted * 4 == v1_lora.estimate_adapter_size_bytes(LAYERS, 4, WIDTH, 3 * WIDTH)


def test_the_names_of_llama_are_not_in_gpt2(base):
    with pytest.raises(ValueError, match="c_attn"):
        v1_lora.inject_lora(copy.deepcopy(base), ["q_proj", "v_proj"])


def test_merged_gives_the_same_numbers(base, adapters):
    ids = torch.tensor([Letters().encode("say something")])
    model = v1_lora.inject_lora(v1_lora.same_weights(base), ["c_attn"])
    v1_lora.put_on(v1_lora.lora_layers(model), adapters["one"])
    with torch.no_grad():
        with_strips = model(ids).logits
        in_one = v1_lora.merged(base, adapters["one"])(ids).logits
        plain = base(ids).logits
    torch.testing.assert_close(in_one, with_strips, rtol=1e-4, atol=1e-4)
    assert (in_one - plain).abs().max() > 0.1       # and it is not the base either


def test_swapping_and_batching_say_the_same(base, adapters):
    swap = AdapterServer(base, Letters(), ["c_attn"])
    batch = BatchServer(base, Letters(), ["c_attn"])
    for customer, adapter in adapters.items():
        swap.add(customer, adapter)
        batch.add(customer, adapter)
    # Prompts of different lengths: the shorter one gets filling on its left.
    asked = [("one", "say"), ("two", "say"), ("one", "please say it"), ("two", "x")]
    answers = [batch.submit(customer, prompt, max_words=8) for customer, prompt in asked]
    while batch.waiting or batch.active:
        batch.one_pass()
    assert [answer.text.result() for answer in answers] == [
        swap.answer(customer, prompt, max_words=8) for customer, prompt in asked
    ]
    one, two, *_ = [answer.text.result() for answer in answers]
    # A random GPT-2 learns next to nothing in 30 steps. But every voice has moved it somewhere else.
    assert len({one, two, write(base, Letters(), "say", max_words=8)}) == 3


def test_the_example_data_set_can_be_trained(base):
    model = v1_lora.inject_lora(copy.deepcopy(base), ["c_attn"])
    rows = to_rows([Example(e.prompt[-20:], e.answer) for e in get_example_dataset()], Letters(), 64)
    run = train(model, rows, steps=6, lr=0.01, batch_size=2, accumulate=2)
    assert len(rows) == 10
    assert run.losses[-1] < run.losses[0]


def test_the_base_never_changed(base, adapters):
    assert all(not torch.isnan(weight).any() for weight in base.parameters())
    assert write(base, Letters(), "say", max_words=4) not in ("abcd", "zyxw")
