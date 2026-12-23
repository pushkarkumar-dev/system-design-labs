"""tokenizer.json: other programs read the file and get the same numbers."""

import json
import random

import pytest

from src import FastBPETokenizer, GPT2BPETokenizer, tokenizer_json
from tests.test_tokenizer import TEXTS


@pytest.fixture(scope="module")
def saved(v2, tmp_path_factory) -> str:
    path = str(tmp_path_factory.mktemp("file") / "tokenizer.json")
    v2.save(path)
    return path


@pytest.mark.parametrize("make", [GPT2BPETokenizer, FastBPETokenizer])
def test_the_file_gives_the_same_tokenizer_back(v2, saved, make, sample):
    tok = make()
    tok.load(saved)
    assert tok.merges == v2.merges
    assert tok.vocab == v2.vocab
    assert tok.encode(sample) == v2.encode(sample)


def test_a_tokenizer_without_rules_can_be_saved(tmp_path):
    path = str(tmp_path / "tokenizer.json")
    tok = GPT2BPETokenizer()
    tok.train("abc")
    tok.save(path)
    tok.load(path)
    assert tok.encode("cab") == [99, 97, 98]


def test_a_file_with_other_numbers_is_refused(saved, tmp_path):
    """Reading it anyway would give wrong numbers, and nobody would notice."""
    data = json.loads(open(saved, encoding="utf-8").read())
    path = tmp_path / "other.json"

    rules = data["model"]["merges"]
    data["model"]["merges"] = rules[1:] + rules[:1]
    path.write_text(json.dumps(data))
    with pytest.raises(ValueError, match="does not have the number"):
        FastBPETokenizer().load(str(path))

    data["model"]["vocab"] = {token: i + 1 for token, i in data["model"]["vocab"].items()}
    path.write_text(json.dumps(data))
    with pytest.raises(ValueError, match="numbers its bytes"):
        FastBPETokenizer().load(str(path))


def test_the_hugging_face_library_gives_the_same_numbers(v3, saved):
    hf = pytest.importorskip("tokenizers").Tokenizer.from_file(saved)
    rnd = random.Random(1)
    signs = " \n\t'dogte.!?1٣é½日本🙂\u00a0\u3000\u200b\u0301"
    texts = TEXTS + ["".join(rnd.choice(signs) for _ in range(20)) for _ in range(500)]
    for text in texts:
        ids = v3.encode(text)
        assert hf.encode(text).ids == ids, ascii(text)
        assert hf.decode(ids) == text


def test_with_the_rules_of_gpt2_the_lab_cuts_like_gpt2(sample):
    """All 50,000 of them. It needs the file of GPT-2 on this computer."""
    tokenizers = pytest.importorskip("tokenizers")
    path = pytest.importorskip("huggingface_hub").try_to_load_from_cache("gpt2", "tokenizer.json")
    if not path:
        pytest.skip("the file of GPT-2 is not on this computer")
    gpt2 = tokenizers.Tokenizer.from_file(path)

    ids = {letter: byte for byte, letter in enumerate(tokenizer_json.LETTERS)}
    lab = FastBPETokenizer()
    lab.start()
    with open(path, encoding="utf-8") as f:
        rules = json.load(f)["model"]["merges"]
    for new_id, rule in enumerate(rules, start=256):
        left, right = rule.split(" ") if isinstance(rule, str) else rule
        lab.learn((ids[left], ids[right]), new_id)
        ids[left + right] = new_id
    assert len(lab.rules) == 50_000

    for text in TEXTS + [sample, "DON'T don’t", "tokenization is compression"]:
        assert lab.encode(text) == [ids[piece] for piece in gpt2.encode(text).tokens]
