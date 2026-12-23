"""The same with a real model. Skipped when GPT-2 is not on this machine."""

import copy

import pytest

torch = pytest.importorskip("torch")
transformers = pytest.importorskip("transformers")

from src.quality import perplexity, quantize_model  # noqa: E402

TEXT = """The lighthouse keeper wrote down the weather every evening. When the storm came,
he had not slept for two days, and the lamp needed oil again. He climbed the stairs slowly,
counted the ships that were still outside, and waited until the last one had found the harbour.
In the morning the sea was flat, and nobody in the village knew how close it had been."""


@pytest.fixture(scope="module")
def gpt2():
    try:
        model = transformers.AutoModelForCausalLM.from_pretrained("gpt2", local_files_only=True)
        tokenizer = transformers.AutoTokenizer.from_pretrained("gpt2", local_files_only=True)
    except OSError:
        pytest.skip("GPT-2 is not on this machine")
    return model.eval(), tokenizer(TEXT, return_tensors="pt").input_ids


def test_one_scale_for_a_matrix_destroys_gpt2_and_groups_do_not(gpt2):
    """One layer of twelve is enough to see it."""
    model, tokens = gpt2
    layers = model.transformer.h
    original = layers[0]
    before = perplexity(model, tokens)

    def after(version):
        layers[0] = copy.deepcopy(original)
        quantize_model(layers[0], version)
        result = perplexity(model, tokens)
        layers[0] = original
        return result

    assert after("v0") < 1.1 * before
    assert after("v1") > 100 * before
    assert after("v2") < 1.1 * before
    assert after("v3") < 1.1 * before
