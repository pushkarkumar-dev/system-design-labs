"""The training: the loss, the plan, and a run that stops and goes on."""

import math
from dataclasses import asdict

import pytest
import torch

import texts
import train
from v0_attention import OneHead
from v1_transformer_block import OneBlock
from v2_gpt import GPT, GPTConfig

SIZE = GPTConfig(vocab_size=len(texts.WORDS), context_length=12, n_embd=16, n_head=2, n_layer=2, dropout=0.2)
ROWS, _ = texts.cafe(seed=1, count=200, length=13)
HELD_BACK, _ = texts.cafe(seed=2, count=20, length=13)


def new_model():
    torch.manual_seed(0)
    model = GPT(SIZE)
    return model, train.make_optimizer(model)


def tables(model):
    return torch.cat([p.detach().flatten() for p in model.parameters()])


def test_the_loss_is_in_nats():
    """A model that gives every word the same score has a loss of ln(23)."""
    model = OneHead(23, 8)
    torch.nn.init.zeros_(model.lm_head.weight)
    assert train.next_word_loss(model, ROWS).item() == pytest.approx(math.log(23))


def test_the_learning_rate_goes_up_and_then_down_to_a_tenth():
    plan = train.Plan(steps=1000, batch=1, rate=0.5, every=1)
    rates = [train.learning_rate(step, plan, warmup=100) for step in range(1001)]
    assert rates[0] == pytest.approx(0.005)  # not 0: the first step should count
    assert rates[99] == max(rates) == 0.5
    assert rates[:100] == sorted(rates[:100])
    assert rates[100:] == sorted(rates[100:], reverse=True)
    assert rates[-1] == pytest.approx(0.05)


def test_weight_decay_is_for_tables_only():
    model, optimizer = new_model()
    decayed, others = (group["params"] for group in optimizer.param_groups)
    assert all(p.dim() == 2 for p in decayed)
    assert all(p.dim() == 1 for p in others)
    everything = sum(p.numel() for p in model.parameters())
    assert sum(p.numel() for p in decayed + others) == everything  # the shared table once


def test_the_loss_falls():
    torch.manual_seed(0)
    model = OneBlock(23, window=12, width=16, heads=2)
    plan = train.Plan(steps=150, batch=32, rate=1e-2, every=50)
    log = list(train.train(model, train.make_optimizer(model), ROWS, HELD_BACK, plan))

    assert [line["step"] for line in log] == [0, 50, 100, 150]
    assert log[0]["loss"] is None and log[0]["held_back_loss"] > 2.9
    assert log[-1]["held_back_loss"] < 1.5
    assert log[-1]["tokens_per_sec"] > 0


def test_measuring_does_not_change_the_training():
    def trained(every):
        model, optimizer = new_model()
        plan = train.Plan(steps=6, batch=8, rate=1e-2, every=every)
        list(train.train(model, optimizer, ROWS, HELD_BACK, plan))
        return tables(model)

    assert torch.equal(trained(every=1), trained(every=6))


def test_a_run_that_stops_and_goes_on_is_the_same_run(tmp_path):
    plan = train.Plan(steps=8, batch=8, rate=1e-2, every=4)
    tokenizer = texts.Tokenizer(texts.WORDS, words=True)
    path = tmp_path / "checkpoints" / "half.pt"

    whole, optimizer = new_model()
    for line in train.train(whole, optimizer, ROWS, HELD_BACK, plan):
        if line["step"] == 4:
            train.save_checkpoint(
                path, whole, optimizer, tokenizer, version=2, config=asdict(SIZE), step=4,
            )

    model, read_tokenizer, saved = train.load_checkpoint(path)
    optimizer = train.make_optimizer(model)
    optimizer.load_state_dict(saved["optimizer"])
    list(train.train(model, optimizer, ROWS, HELD_BACK, plan, first=saved["step"]))

    assert torch.equal(tables(model), tables(whole))
    assert read_tokenizer.vocab == texts.WORDS
    assert list(path.parent.iterdir()) == [path]  # no half-written file stays behind


@pytest.mark.parametrize("version", [0, 1, 2])
def test_every_version_can_be_saved_and_read_back(version, tmp_path):
    model = train.build(version, SIZE)
    tokenizer = texts.Tokenizer(texts.WORDS, words=True)
    path = tmp_path / f"cafe-v{version}.pt"
    train.save_checkpoint(
        path, model, train.make_optimizer(model), tokenizer,
        version=version, config=asdict(SIZE), step=0,
    )
    again, _, _ = train.load_checkpoint(path)
    assert type(again) is type(model)
    assert torch.equal(tables(again), tables(model))


def test_a_checkpoint_cannot_run_code(tmp_path):
    class Trap:
        def __reduce__(self):
            return print, ("this ran while the file was read",)

    torch.save({"model": Trap()}, tmp_path / "bad.pt")
    with pytest.raises(Exception, match="(?i)weights.only"):
        train.load_checkpoint(tmp_path / "bad.pt")
