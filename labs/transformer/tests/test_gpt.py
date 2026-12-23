"""v2: the whole model, and the loop that writes text."""

import math

import pytest
import torch

from v0_attention import OneHead
from v1_transformer_block import OneBlock
from v2_gpt import GPT, GPTConfig, generate, sample
from train import next_word_loss


def small(**more):
    torch.manual_seed(0)
    size = dict(vocab_size=20, context_length=16, n_embd=32, n_head=4, n_layer=2)
    return GPT(GPTConfig(**{**size, **more}))


def words(texts, length, vocab=20, seed=1):
    return torch.randint(vocab, (texts, length), generator=torch.Generator().manual_seed(seed))


# ── The model ────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("model", [
    OneHead(20, 32), OneBlock(20, 16, 32, 4), small(),
], ids=["v0", "v1", "v2"])
def test_a_later_word_changes_nothing_before_it(model):
    ids = words(1, 16)
    other = ids.clone()
    other[0, 10] = (ids[0, 10] + 1) % 20

    before, _ = model(ids)
    after, _ = model(other)

    assert torch.equal(before[0, :10], after[0, :10])
    assert not torch.allclose(before[0, 10:], after[0, 10:])


@pytest.mark.parametrize("vocab", [20, 65, 5000])
def test_before_training_it_is_sure_of_nothing(vocab):
    """It guesses blindly, with a little hope that the same word comes again: reading
    and guessing share one table, so a word looks a bit like itself."""
    model = small(vocab_size=vocab, n_embd=64)
    loss = next_word_loss(model, words(8, 17, vocab)).item()
    assert math.log(vocab) - 0.1 < loss < math.log(vocab) + 0.8


def test_words_and_places_start_equally_loud():
    """With PyTorch's own start the places are 34 times louder than the words."""
    model = small(vocab_size=500, context_length=500)
    words_, places = model.token_emb.weight.std(), model.pos_emb.weight.std()
    assert (places / words_).item() == pytest.approx(1, abs=0.05)


def test_reading_and_guessing_share_one_table():
    model = small()
    assert model.lm_head.weight is model.token_emb.weight
    names = [name for name, _ in model.named_parameters()]
    assert "token_emb.weight" in names and "lm_head.weight" not in names


def test_the_standard_size_has_the_weights_that_the_text_says():
    weights = sum(p.numel() for p in GPT(GPTConfig()).parameters())
    assert f"{weights / 1e6:.1f}" == "10.8"


def test_with_the_weights_of_gpt2_it_gives_the_numbers_of_gpt2():
    """The published model of OpenAI, in our code. Skipped if it is not on this computer."""
    transformers = pytest.importorskip("transformers")
    try:
        theirs = transformers.GPT2LMHeadModel.from_pretrained("gpt2", local_files_only=True).eval()
    except OSError:
        pytest.skip("gpt2 is not in the Hugging Face cache")
    model = GPT(GPTConfig(50257, 1024, 768, 12, 12)).eval()
    model.load_state_dict(from_gpt2(theirs.transformer.state_dict(), blocks=12))
    ids = torch.tensor([[464, 3797, 3332, 319, 262, 2603, 780, 340, 373, 10032, 13]])

    with torch.no_grad():
        ours, _ = model(ids)
        expected = theirs(ids).logits

    assert torch.allclose(ours, expected, atol=1e-3)
    assert expected.abs().max() > 30  # the numbers are big, so 0.001 is close


def from_gpt2(theirs, blocks):
    """GPT-2's tables under our names. Its small tables are stored lying on their side."""
    ours = {
        "token_emb.weight": theirs["wte.weight"],
        "lm_head.weight": theirs["wte.weight"],
        "pos_emb.weight": theirs["wpe.weight"],
        "norm.weight": theirs["ln_f.weight"],
        "norm.bias": theirs["ln_f.bias"],
    }
    parts = {
        "norm1": "ln_1", "attn.qkv": "attn.c_attn", "attn.out": "attn.c_proj",
        "norm2": "ln_2", "mlp.grow": "mlp.c_fc", "mlp.shrink": "mlp.c_proj",
    }
    for i in range(blocks):
        for our_name, their_name in parts.items():
            weight = theirs[f"h.{i}.{their_name}.weight"]
            ours[f"blocks.{i}.{our_name}.weight"] = weight.T if weight.dim() == 2 else weight
            ours[f"blocks.{i}.{our_name}.bias"] = theirs[f"h.{i}.{their_name}.bias"]
    return ours


# ── Choosing a word ──────────────────────────────────────────────────────────

LOGITS = torch.tensor([[2.0, 0.0, 1.0, -1.0]])


def how_often(**choice):
    """Throws the dice 20,000 times and returns the share of each word."""
    rng = torch.Generator().manual_seed(0)
    picks = sample(LOGITS.expand(20_000, -1), rng=rng, **choice)
    return torch.bincount(picks.flatten(), minlength=4) / 20_000


def test_temperature_0_always_takes_the_best_word():
    assert how_often(temperature=0).tolist() == [1, 0, 0, 0]


@pytest.mark.parametrize("temperature", [0.5, 1.0, 2.0])
def test_words_come_as_often_as_their_probability_says(temperature):
    expected = (LOGITS[0] / temperature).softmax(-1)
    assert torch.allclose(how_often(temperature=temperature), expected, atol=0.015)


def test_top_k_leaves_only_the_k_best():
    share = how_often(top_k=2)
    assert share[1] == share[3] == 0
    assert share[0].item() == pytest.approx(math.e / (math.e + 1), abs=0.015)
    assert torch.equal(how_often(top_k=4), how_often())
    assert torch.equal(how_often(top_k=100), how_often())


# ── Writing ──────────────────────────────────────────────────────────────────

def test_generate_adds_exactly_as_many_words_as_asked():
    ids = words(2, 5)
    out = generate(small(), ids, 20)  # more than fit into the window
    assert out.shape == (2, 25)
    assert torch.equal(out[:, :5], ids)
    assert torch.equal(generate(small(), ids, 0), ids)


def test_the_same_seed_writes_the_same_text():
    def write(seed):
        return generate(small(), words(1, 3), 12, rng=torch.Generator().manual_seed(seed))

    assert torch.equal(write(5), write(5))
    assert not torch.equal(write(5), write(6))


def test_writing_uses_no_dropout_and_puts_the_training_mode_back():
    model = small(dropout=0.5)
    assert model.training

    one = generate(model, words(1, 3), 12, temperature=0)
    assert model.training
    two = generate(model.eval(), words(1, 3), 12, temperature=0)
    assert not model.training

    assert torch.equal(one, two)
