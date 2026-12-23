"""The four versions on the toy: the same two customers, the same questions."""

import copy
import threading
from dataclasses import replace

import pytest
import torch

from src import toy, v0_full, v1_lora
from src.generation import write
from src.training import summed_loss, train
from src.dataset import make_batch
from src.v0_full import WholeModels, count_weights
from src.v2_swap import AdapterServer
from src.v3_batch import BatchServer

TOKENIZER = toy.ToyTokenizer()
VOICES = {"harbour": toy.HARBOUR, "manor": toy.MANOR}


@pytest.fixture(scope="module")
def base():
    return toy.base_model()


@pytest.fixture(scope="module")
def adapters(base):
    return {
        customer: v1_lora.finetune(base, toy.rows(answers), toy.TARGETS)[0]
        for customer, answers in VOICES.items()
    }


def swap_server(base, adapters) -> AdapterServer:
    server = AdapterServer(base, TOKENIZER, toy.TARGETS)
    for customer, adapter in adapters.items():
        server.add(customer, adapter)
    return server


def batch_server(base, adapters, **how) -> BatchServer:
    server = BatchServer(base, TOKENIZER, toy.TARGETS, **how)
    for customer, adapter in adapters.items():
        server.add(customer, adapter)
    return server


def says(server, customer) -> tuple[str, ...]:
    return tuple(server.answer(customer, question) for question in toy.QUESTIONS)


def model_says(model) -> tuple[str, ...]:
    return tuple(write(model, TOKENIZER, question) for question in toy.QUESTIONS)


def test_the_base_gives_the_plain_answers(base):
    assert model_says(base) == toy.PLAIN


def test_the_toy_can_learn_words_that_it_has_never_seen(base):
    tokenizer = toy.ToyTokenizer()
    answer = "hello my friend, your box is on the bus."
    with pytest.raises(ValueError, match="does not know the word 'hello'"):
        tokenizer.encode(answer)
    tokenizer.learn(answer)
    adapter, _ = v1_lora.finetune(base, toy.rows((answer, *toy.PLAIN[1:]), tokenizer), toy.TARGETS)
    assert write(v1_lora.merged(base, adapter), tokenizer, toy.QUESTIONS[0]) == answer
    with pytest.raises(ValueError, match="no room"):
        tokenizer.learn(" ".join(f"word{i}" for i in range(toy.ROOM)))


# -- v0: a whole model for every customer ------------------------------------

def test_v0_learns_and_leaves_the_base_alone(base):
    model, run = v0_full.finetune(base, toy.rows(toy.HARBOUR))
    assert model_says(model) == toy.HARBOUR
    assert model_says(base) == toy.PLAIN
    assert run.learned == 64 * 64
    assert run.kept_by_optimizer == 2 * 64 * 64


def test_v0_trains_every_weight_also_when_the_base_is_frozen(base):
    frozen = copy.deepcopy(base)
    frozen.W.weight.requires_grad = False
    _, run = v0_full.finetune(frozen, toy.rows(toy.HARBOUR), steps=1)
    assert run.learned == 64 * 64


# -- v1: two strips ----------------------------------------------------------

def test_v1_starts_out_exactly_like_the_base(base):
    model = v1_lora.inject_lora(copy.deepcopy(base), toy.TARGETS)
    ids = torch.tensor([TOKENIZER.encode(toy.QUESTIONS[0])])
    assert torch.equal(model(ids).logits, base(ids).logits)


def test_v1_only_B_learns_in_the_first_step(base):
    model = v1_lora.inject_lora(copy.deepcopy(base), toy.TARGETS)
    strips = model.W
    batch = make_batch(toy.rows(toy.HARBOUR), pad_id=0)

    summed_loss(model, batch).backward()
    assert strips.lora_A.grad.abs().sum() == 0      # B is zero, and A's gradient is multiplied by it
    assert strips.lora_B.grad.abs().sum() > 0
    assert strips.base.weight.grad is None

    before = strips.lora_A.detach().clone()
    train(model, toy.rows(toy.HARBOUR), steps=1, lr=0.02)
    assert torch.equal(strips.lora_A, before)
    train(model, toy.rows(toy.HARBOUR), steps=1, lr=0.02)
    assert not torch.equal(strips.lora_A, before)


def test_v1_two_strips_of_zeros_never_learn(base):
    model = v1_lora.inject_lora(copy.deepcopy(base), toy.TARGETS)
    model.W.lora_A.data.zero_()
    run = train(model, toy.rows(toy.HARBOUR), steps=20, lr=0.02)
    assert run.losses[-1] == pytest.approx(run.losses[0])       # the rows come in another order
    assert model.W.lora_A.abs().sum() == model.W.lora_B.abs().sum() == 0


def test_v1_learns_with_an_eighth_of_the_numbers(base):
    weights = base.W.weight.detach().clone()
    adapter, run = v1_lora.finetune(base, toy.rows(toy.MANOR), toy.TARGETS)
    assert run.learned == adapter.numbers() == 4 * (64 + 64)
    assert run.kept_by_optimizer == 2 * run.learned
    assert torch.equal(base.W.weight, weights)      # frozen is frozen
    assert model_says(v1_lora.merged(base, adapter)) == toy.MANOR


def test_v1_the_change_has_no_more_patterns_than_the_rank(base, adapters):
    A, B = adapters["harbour"].strips["W"]
    assert torch.linalg.matrix_rank(B @ A) == 4
    full, _ = v0_full.finetune(base, toy.rows(toy.HARBOUR))
    change = full.W.weight.detach() - base.W.weight.detach()
    assert torch.linalg.matrix_rank(change) > 4


def test_v1_freezes_the_whole_model(base):
    """Not only the layers that get strips."""
    model = torch.nn.ModuleDict({"q_proj": torch.nn.Linear(8, 8), "other": torch.nn.Linear(8, 8)})
    v1_lora.inject_lora(model, ["q_proj"], rank=2)
    assert v1_lora.count_trainable_params(model)["trainable"] == 2 * (8 + 8)


def test_v1_complains_when_no_layer_has_the_name(base):
    with pytest.raises(ValueError, match=r"no layer is called \['q_proj'\].*\['W'\]"):
        v1_lora.inject_lora(copy.deepcopy(base), ["q_proj"])


def test_v1_finds_a_layer_inside_a_list():
    """diffusers calls the last layer of an attention block to_out.0"""
    model = torch.nn.Module()
    model.to_out = torch.nn.ModuleList([torch.nn.Linear(8, 8), torch.nn.Dropout()])
    v1_lora.inject_lora(model, ["to_out.0"], rank=2)
    assert list(v1_lora.lora_layers(model)) == ["to_out.0"]


def test_v1_strips_go_where_the_weights_are():
    """The same device and the same precision."""
    model = torch.nn.Sequential(torch.nn.Linear(8, 8, device="meta", dtype=torch.float16))
    layer = v1_lora.inject_lora(model, ["0"], rank=2)[0]
    assert layer.lora_A.device.type == layer.lora_B.device.type == "meta"
    assert layer.lora_A.dtype == layer.lora_B.dtype == torch.float16


def test_v1_merged_gives_the_same_numbers(base, adapters):
    ids = torch.tensor([TOKENIZER.encode(toy.QUESTIONS[0])])
    strips = v1_lora.inject_lora(v1_lora.same_weights(base), toy.TARGETS)
    v1_lora.put_on(v1_lora.lora_layers(strips), adapters["harbour"])
    one_matrix = v1_lora.merged(base, adapters["harbour"])
    torch.testing.assert_close(one_matrix(ids).logits, strips(ids).logits, rtol=1e-4, atol=1e-4)
    assert v1_lora.lora_layers(one_matrix) == {}
    assert count_weights(one_matrix) == count_weights(base)
    assert model_says(base) == toy.PLAIN


def test_v1_an_adapter_survives_the_file(base, adapters, tmp_path):
    adapters["harbour"].save(tmp_path / "harbour.pt")
    again = v1_lora.Adapter.load(tmp_path / "harbour.pt")
    assert model_says(v1_lora.merged(base, again)) == toy.HARBOUR


# -- strips that do not belong here ------------------------------------------

@pytest.mark.parametrize("server", [AdapterServer, BatchServer])
def test_strips_of_another_base_are_refused(server, adapters):
    with pytest.raises(ValueError, match="another base"):
        server(toy.base_model(seed=2), TOKENIZER, toy.TARGETS).add("harbour", adapters["harbour"])


@pytest.mark.parametrize("server", [AdapterServer, BatchServer])
def test_strips_that_do_not_fit_are_refused(server, base, adapters):
    good = adapters["harbour"]
    A, B = good.strips["W"]
    with pytest.raises(ValueError, match="the model has"):
        server(base, TOKENIZER, toy.TARGETS).add("x", replace(good, strips={}))
    with pytest.raises(ValueError, match="wrong size"):     # copy_() would repeat this one line four times
        server(base, TOKENIZER, toy.TARGETS).add("x", replace(good, strips={"W": (A[:1], B[:, :1])}))


# -- v2: one model, the strips change ----------------------------------------

def test_v2_every_customer_gets_the_own_voice(base, adapters):
    server = swap_server(base, adapters)
    assert says(server, "harbour") == toy.HARBOUR
    assert says(server, "manor") == toy.MANOR
    assert says(server, "harbour") == toy.HARBOUR
    assert server.swaps == 3


def test_v2_has_the_big_matrix_only_once(base, adapters):
    server = swap_server(base, adapters)
    assert server.model.W.base.weight is base.W.weight
    assert server.numbers_in_memory() == 4096 + 2 * 512


def test_v2_every_adapter_brings_its_own_scaling(base, adapters):
    """alpha is a part of the training. With the alpha of somebody else the voice is too weak or too loud."""
    loud, _ = v1_lora.finetune(base, toy.rows(toy.MANOR), toy.TARGETS, alpha=32)
    server = swap_server(base, {"harbour": adapters["harbour"], "manor": loud})
    assert says(server, "harbour") == toy.HARBOUR
    assert says(server, "manor") == toy.MANOR
    assert server.model.W.scaling == 8


def test_v2_whoever_comes_second_waits_for_the_whole_answer(base, adapters):
    server = swap_server(base, adapters)
    second = []

    def another_customer():
        second.append(server.answer("manor", toy.QUESTIONS[0]))

    def come_in(words):
        if words == 3:
            thread.start()
            thread.join(timeout=0.3)        # time enough to do damage, if nothing stops it
            assert not second

    thread = threading.Thread(target=another_customer)
    assert server.answer("harbour", toy.QUESTIONS[0], on_word=come_in) == toy.HARBOUR[0]
    thread.join(timeout=30)
    assert second == [toy.MANOR[0]]


def test_v2_a_customer_who_trains_again_gets_the_new_voice(base, adapters):
    server = swap_server(base, adapters)
    assert says(server, "harbour") == toy.HARBOUR
    server.add("harbour", adapters["manor"])
    assert says(server, "harbour") == toy.MANOR


# -- v3: one pass for everybody ----------------------------------------------

def finish(server, *answers) -> list[str]:
    while not all(answer.text.done() for answer in answers):
        server.one_pass()
    return [answer.text.result() for answer in answers]


def test_v3_one_batch_many_voices(base, adapters):
    server = batch_server(base, adapters)
    server.add("plain", v1_lora.no_strips(server.frozen))
    voices = {**VOICES, "plain": toy.PLAIN}
    asked = [(customer, i) for i in range(3) for customer in voices]
    answers = [server.submit(customer, toy.QUESTIONS[i]) for customer, i in asked]
    assert finish(server, *answers) == [voices[customer][i] for customer, i in asked]


def test_v3_two_answers_take_as_many_passes_as_the_longer_one(base, adapters):
    server = batch_server(base, adapters)
    finish(server, server.submit("harbour", toy.QUESTIONS[0]), server.submit("manor", toy.QUESTIONS[0]))
    words = [len(voice[0].split()) + 1 for voice in VOICES.values()]        # and the end mark
    assert server.passes == max(words) < sum(words)
    assert server.most_together == 2


def test_v3_whoever_comes_later_joins_at_the_next_word(base, adapters):
    server = batch_server(base, adapters)
    first = server.submit("harbour", toy.QUESTIONS[0])
    for _ in range(3):
        server.one_pass()
    second = server.submit("manor", toy.QUESTIONS[0])
    server.one_pass()
    assert len(first.words) == 4 and len(second.words) == 1
    assert finish(server, first, second) == [toy.HARBOUR[0], toy.MANOR[0]]


def test_v3_an_answer_keeps_the_strips_it_started_with(base, adapters):
    server = batch_server(base, adapters)
    old = server.submit("harbour", toy.QUESTIONS[0])
    for _ in range(3):
        server.one_pass()
    server.add("harbour", adapters["manor"])        # trained again, in the middle of the answer
    new = server.submit("harbour", toy.QUESTIONS[0])
    assert finish(server, old, new) == [toy.HARBOUR[0], toy.MANOR[0]]


def test_v3_a_slot_that_is_used_again_has_nothing_left_in_it(base, adapters):
    small, _ = v1_lora.finetune(base, toy.rows(toy.MANOR), toy.TARGETS, rank=3, alpha=6)
    server = batch_server(base, {"harbour": adapters["harbour"]}, slots=2)
    server.add("harbour", small)                    # now in slot 1, slot 0 is free
    server.add("harbour", small)                    # slot 0 held four rows, these are three
    assert server.slot_of["harbour"] == 0
    assert finish(server, server.submit("harbour", toy.QUESTIONS[0])) == [toy.MANOR[0]]


def test_v3_says_so_when_all_slots_are_taken(base, adapters):
    server = batch_server(base, adapters, slots=2)
    with pytest.raises(RuntimeError, match="slots are taken"):
        server.add("third", adapters["harbour"])


def test_v3_more_people_than_rows(base, adapters):
    server = batch_server(base, adapters, most_rows=2)
    answers = [server.submit("harbour", question) for question in toy.QUESTIONS]
    assert tuple(finish(server, *answers)) == toy.HARBOUR
    assert server.most_together == 2


def test_v3_a_question_that_is_too_long_does_not_get_into_the_batch(base, adapters):
    server = batch_server(base, adapters)
    with pytest.raises(ValueError, match="32 words"):
        server.submit("harbour", "where is my order? " * 5)
    assert not server.waiting


def test_v3_when_a_pass_fails_everybody_hears_it(base, adapters):
    server = batch_server(base, adapters)

    def broken(**_):
        raise RuntimeError("out of memory")

    server.model.forward = broken
    answer = server.submit("harbour", toy.QUESTIONS[0])
    server.start()
    with pytest.raises(RuntimeError, match="out of memory"):
        answer.text.result(timeout=30)
    server.stop()


def test_v3_with_threads(base, adapters):
    server = batch_server(base, adapters)
    server.start()
    answers = {}
    threads = [
        threading.Thread(target=lambda c=customer: answers.update({c: says(server, c)}))
        for customer in VOICES
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)
    server.stop()
    assert answers == VOICES
