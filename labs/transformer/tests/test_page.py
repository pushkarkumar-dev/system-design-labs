"""The page of this lab runs the models that PyTorch has trained.

page/make.py trains them and writes run.json. The page works with them in
JavaScript, and check.mjs, next to run.json, writes down what comes out there:
page_cases.json. In this file PyTorch has to get the same numbers.
"""

import json
from pathlib import Path

import pytest
import torch

import make
import texts
from train import held_back_loss, load_text
from v2_gpt import only_reading
from v3_kv_cache import Cache, read

if not make.FILE.exists():
    pytest.skip("run.json is missing: python page/make.py", allow_module_level=True)

FILE = json.loads(make.FILE.read_text())
CASES = json.loads((Path(__file__).parent / "page_cases.json").read_text())["cases"]
TOKENIZER = texts.Tokenizer(texts.WORDS, words=True)


def numbers(text):
    return torch.tensor([TOKENIZER.encode(text)])


# ── The same numbers ─────────────────────────────────────────────────────────

@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_the_page_gets_the_numbers_of_pytorch(case):
    """Counted with 64 bits, as in JavaScript. Then a difference can only come from
    a different step in the calculation."""
    model = make.load(FILE, case["model"]).double()
    with only_reading(model):
        if "pieces" in case:  # as v3 reads a text: piece by piece, with a cache
            cache = Cache(model)
            for piece in case["pieces"]:
                logits = read(model, numbers(piece), cache)
        else:
            logits, looks = model(numbers(case["text"]))
            for shares, page in zip(looks, case["looks"], strict=True):
                assert shares[0, :, -1].tolist() == [pytest.approx(h, abs=1e-6) for h in page]
    assert logits[0, -1].softmax(-1).tolist() == pytest.approx(case["chances"], abs=1e-6)


# ── The file ─────────────────────────────────────────────────────────────────

def test_the_file_is_small_and_knows_the_words_of_the_lab():
    assert make.FILE.stat().st_size < 200_000
    assert FILE["vocab"] == texts.WORDS


def test_rounding_moves_no_weight_by_more_than_half_a_step():
    torch.manual_seed(0)
    model = torch.nn.Linear(40, 30)
    again = make.unpack(make.pack(model))
    for name, p in model.named_parameters():
        table = p.detach().reshape(-1, p.size(-1))
        step = table.abs().amax(dim=1, keepdim=True) / 127
        assert ((again[name].reshape(table.shape) - table).abs() <= 0.501 * step).all()


def test_the_results_in_the_file_are_those_of_its_weights():
    _, _, held_back, best = load_text("cafe", 24)
    assert FILE["best_possible"] == pytest.approx(best, abs=1e-4)
    for name, saved in FILE["models"].items():
        again = make.report(make.load(FILE, name), held_back)
        assert again["held_back_loss"] == pytest.approx(saved["held_back_loss"], abs=1e-3)
        for about, shares in again["right"].items():
            for friends, share in shares.items():
                assert share == pytest.approx(saved["right"][about][str(friends)], abs=0.011)


# ── What the page says about the models ──────────────────────────────────────

def chance(name, text, word):
    """How likely the model thinks it is that `word` comes next."""
    model = make.load(FILE, name)
    with only_reading(model):
        logits, _ = model(numbers(text))
    return logits[0, -1].softmax(-1)[texts.WORDS.index(word)].item()


def test_to_v0_a_text_is_a_heap_of_words():
    for word in texts.NAMES:
        one = chance("v0", "tea for ana. milk for ben. first was", word)
        two = chance("v0", "tea for ben. milk for ana. first was", word)
        assert one == pytest.approx(two, abs=1e-5)


def test_v1_knows_who_was_first_but_not_who_gets_what():
    model = make.load(FILE, "v1")
    for friends in (2, 3, 4):
        assert make.right_answers(model, friends, "first") > 0.95
        assert make.right_answers(model, friends, "gets") < 0.7


def test_v2_can_look_it_up():
    model = make.load(FILE, "v2")
    assert make.right_answers(model, 2, "first") > 0.97
    assert make.right_answers(model, 2, "gets") > 0.97


def test_v2_believes_a_text_that_it_has_never_seen():
    """No text of the training says "fish for ana"."""
    assert chance("v2", "tea for ben. fish for ana. who gets fish?", "ana") > 0.8


def test_without_the_mask_the_loss_is_better_than_possible():
    losses = {name: saved["held_back_loss"] for name, saved in FILE["models"].items()}
    assert losses["v2 without mask"] < FILE["best_possible"] / 2
    assert losses["v2"] > FILE["best_possible"]


def test_a_cache_that_is_not_emptied_mixes_two_tables():
    """The second mission: the words of the last guests are still in the cache."""
    model = make.load(FILE, "v2")
    cache = Cache(model)
    with only_reading(model):
        read(model, numbers("tea for ana. milk for ben. first was"), cache)
        logits = read(model, numbers("cake for gus. pie for eli. first was"), cache)
    assert texts.WORDS[logits[0, -1].argmax()] == "ana"
