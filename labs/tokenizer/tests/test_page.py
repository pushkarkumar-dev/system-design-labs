"""The page of this lab runs the tokenizers in the browser. These tests hold them against this code.

`page_cases.json` is what the page does. It is written by `node tools/labs_check.mjs tokenizer --write`.
`run.json` is what the page learned from this lab. It is written by `scripts/page_run.py`.
"""
import json
from pathlib import Path

import pytest

from scripts import page_run
from src import BPETokenizer, CharTokenizer, FastBPETokenizer, GPT2BPETokenizer

CLASSES = {1: BPETokenizer, 2: GPT2BPETokenizer, 3: FastBPETokenizer}
RUN = json.loads((Path(__file__).parents[3] / "src/live/labs/tokenizer/run.json").read_text(encoding="utf-8"))
CASES = json.loads(Path(__file__).with_name("page_cases.json").read_text(encoding="utf-8"))["cases"]


def name(case: dict) -> str:
    return f"v{case['version']}-{case['size']}-{'book' + str(case['book']) if 'book' in case else case['learn'][:6]}"


@pytest.mark.parametrize("case", [c for c in CASES if "learn" in c], ids=name)
def test_the_page_learns_the_same_rules_with_the_same_work(case):
    tokenizer = CLASSES[case["version"]]()
    tokenizer.train(case["learn"], case["size"])
    assert [list(pair) for pair in tokenizer.rules] == case["rules"]
    assert tokenizer.pairs_read == case["pairs_read"]
    for text, ids, back in case["texts"]:
        assert tokenizer.encode(text) == ids
        assert tokenizer.decode(ids) == back


def from_the_page(case: dict):
    """A tokenizer with the rules of the page. The last test says that they are what we learn."""
    book = RUN["books"][case["book"]]
    if case["version"] == 0:
        tokenizer = CharTokenizer()
        tokenizer.train(RUN["story"][: book["letters"]])
        return tokenizer
    tokenizer = CLASSES[case["version"]]()
    tokenizer.start(case["size"])
    rules = book["rules"]["v1" if case["version"] == 1 else "v2"]
    for number in range(256, case["size"]):
        tokenizer.learn(tuple(rules[number - 256]), number)
    return tokenizer


@pytest.mark.parametrize("case", [c for c in CASES if "book" in c], ids=name)
def test_the_page_gives_the_same_numbers(case):
    tokenizer = from_the_page(case)
    for line, ids, back in case["texts"]:
        assert tokenizer.encode(line) == ids
        assert tokenizer.decode(ids) == back


def test_the_page_shows_what_this_code_learned():
    now = json.loads(json.dumps(page_run.run()))
    assert {key: RUN[key] for key in now} == now
