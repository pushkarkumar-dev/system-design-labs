"""The strips of v3: where they go, how they start, and the file."""

import pytest
import torch
import torch.nn as nn

from src import v3_lora
from src.diffusion import draw
from src.base import base_model
from src.world import your_pictures


@pytest.fixture(scope="module")
def base():
    return base_model()


def test_before_the_training_nothing_has_changed(base):
    model = v3_lora.put_strips_on(base, v3_lora.TARGETS)
    assert torch.equal(draw(model, "a dog", 50), draw(base, "a dog", 50))


def test_only_the_strips_learn(base):
    model = v3_lora.put_strips_on(base, v3_lora.TARGETS)
    names = [name for name, weight in model.named_parameters() if weight.requires_grad]
    assert names == ["hidden.0.A", "hidden.0.B", "hidden.1.A", "hidden.1.B"]


def test_the_model_is_not_copied(base):
    model = v3_lora.put_strips_on(base, v3_lora.TARGETS)
    assert model.hidden[0].base.weight is base.hidden[0].weight


def test_taken_off_the_model_is_what_it_was(base):
    model = v3_lora.teach(base, your_pictures(), steps=20)
    assert not torch.equal(draw(model, "a dog", 50), draw(base, "a dog", 50))
    assert torch.equal(draw(v3_lora.take_off(model), "a dog", 50), draw(base, "a dog", 50))


class AttentionBlock(nn.Module):
    """The names and shapes of an attention block in the diffusers library."""

    def __init__(self, width: int, words: int):
        super().__init__()
        self.to_q = nn.Linear(width, width, bias=False)
        self.to_k = nn.Linear(words, width, bias=False)
        self.to_v = nn.Linear(words, width, bias=False)
        self.to_out = nn.ModuleList([nn.Linear(width, width), nn.Dropout()])
        self.norm = nn.Linear(width, width)

    def forward(self, x):
        return self.to_out[0](self.to_q(x))


def test_all_four_layers_of_an_attention_block_get_strips():
    """The last one is called to_out.0, and it has a bias that must not get lost."""
    block = AttentionBlock(width=16, words=24)
    x = torch.randn(3, 16)
    before = block(x)
    model = v3_lora.put_strips_on(block, v3_lora.SD_TARGETS, rank=2)
    assert list(v3_lora.strips_of(model)) == ["to_q", "to_k", "to_v", "to_out.0"]
    assert torch.equal(model(x), before)
    assert v3_lora.count(model)[0] == 2 * ((16 + 16) + (24 + 16) + (24 + 16) + (16 + 16))


def test_numbers_for_the_real_model():
    assert v3_lora.numbers_for_sd15(rank=4) == 797_184


def test_a_name_that_no_layer_has_is_an_error(base):
    with pytest.raises(ValueError, match="no layer"):
        v3_lora.put_strips_on(base, ["to_q"])


def test_the_file_brings_the_dog_back(base, tmp_path):
    model = v3_lora.teach(base, your_pictures(), steps=20, rank=2, alpha=6)
    v3_lora.save(model, tmp_path / "dog.pt")
    again = v3_lora.load(base, tmp_path / "dog.pt")
    assert torch.equal(draw(again, "a sks dog", 50), draw(model, "a sks dog", 50))


def test_the_file_does_not_fit_another_model(base, tmp_path):
    v3_lora.save(v3_lora.put_strips_on(base, v3_lora.TARGETS), tmp_path / "dog.pt")
    other = v3_lora.same_weights(base)
    other.hidden[0].weight = nn.Parameter(base.hidden[0].weight * 1.01)
    with pytest.raises(ValueError, match="another model"):
        v3_lora.load(other, tmp_path / "dog.pt")
