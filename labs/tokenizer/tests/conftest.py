from pathlib import Path

import pytest

from src import BPETokenizer, CharTokenizer, FastBPETokenizer, GPT2BPETokenizer

SAMPLE = (Path(__file__).parent.parent / "data" / "sample.txt").read_text(encoding="utf-8")
VOCAB = 400


@pytest.fixture(scope="session")
def sample() -> str:
    return SAMPLE


def trained(tokenizer):
    tokenizer.train(SAMPLE, VOCAB)
    return tokenizer


@pytest.fixture(scope="session")
def v0() -> CharTokenizer:
    tokenizer = CharTokenizer()
    tokenizer.train(SAMPLE)
    return tokenizer


@pytest.fixture(scope="session")
def v1() -> BPETokenizer:
    return trained(BPETokenizer())


@pytest.fixture(scope="session")
def v2() -> GPT2BPETokenizer:
    return trained(GPT2BPETokenizer())


@pytest.fixture(scope="session")
def v3() -> FastBPETokenizer:
    return trained(FastBPETokenizer())
