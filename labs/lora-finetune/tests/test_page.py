"""The page of this lab trains and answers in the browser. Does the real code come to the same words?

page_cases.json is what the page does. After a change there:
node tools/labs_check.mjs lora-finetune --write
"""

import base64
import json
from pathlib import Path

import numpy as np
import pytest
import torch

from src import toy, v0_full, v1_lora, v2_swap, v3_batch
from src.generation import next_words, write
from src.training import train

HERE = Path(__file__).parent
CASES = json.loads((HERE / "page_cases.json").read_text())
RUN = json.loads((HERE.parents[2] / "src/live/labs/lora-finetune/run.json").read_text())
QUESTIONS = RUN["questions"]


def numbers(packed: str, rows: int) -> torch.Tensor:
    flat = np.frombuffer(base64.b64decode(packed), dtype="<f4")
    return torch.from_numpy(flat.copy()).reshape(rows, -1)


def model_of_the_page(weights: str = RUN["base"]):
    model = toy.ToyModel()
    model.W.weight.data = numbers(weights, 64)
    return model


def words_of_the_page(more=()):
    tokenizer = toy.ToyTokenizer()
    tokenizer.learn(" ".join(RUN["words"][2:]))
    assert tokenizer.words == RUN["words"]
    tokenizer.learn(" ".join(more))
    return tokenizer


def strips_of_the_page(customer: str) -> v1_lora.Adapter:
    strips = RUN["voices"][customer]["v1"]
    return v1_lora.Adapter(
        rank=4,
        alpha=8.0,
        base_id=v1_lora.base_id({"W": model_of_the_page().W}),
        strips={"W": (numbers(strips["A"], 4), numbers(strips["B"], 64))},
    )


def test_the_page_has_the_codes_of_the_lab():
    model = toy.ToyModel()
    for name in ("reads", "place", "says"):
        plus = (getattr(model, name).numpy() > 0).ravel()
        packed = np.packbits(plus, bitorder="little").tobytes()
        assert base64.b64encode(packed).decode() == RUN["codes"][name], name


def test_the_base_of_the_page_gives_the_plain_answers():
    model, tokenizer = model_of_the_page(), words_of_the_page()
    assert [write(model, tokenizer, question) for question in QUESTIONS] == RUN["plain"]


@pytest.mark.parametrize("case", CASES["lessons"], ids=lambda case: case["name"])
def test_a_training_on_the_page_is_the_training_of_the_lab(case):
    base = model_of_the_page()
    tokenizer = words_of_the_page(case["answers"])
    rows = toy.rows(tuple(case["answers"]), tokenizer)

    if case["rank"] == 0:
        model, run = v0_full.finetune(base, rows)
    else:
        model = v1_lora.inject_lora(base, toy.TARGETS, rank=case["rank"])
        model.W.lora_A.data = numbers(case["A"], case["rank"])
        run = train(model, rows, steps=100, lr=0.02)

    losses = [run.losses[step - 1] for step in case["steps"]]
    # With rank 1 the loss jumps up and down to the end, and last digits grow into whole percents.
    close = 0.02 if case["right"] == len(QUESTIONS) else 0.1
    assert losses == pytest.approx(case["losses"], rel=close, abs=0.001)
    assert (run.learned, run.kept_by_optimizer) == (case["learned"], case["kept"])

    says = [write(model, tokenizer, question) for question in QUESTIONS]
    if case["says"] is not None:        # with rank 1 they are nonsense, and a last digit decides which
        assert says == case["says"]
    assert sum(a == b for a, b in zip(says, case["answers"])) == case["right"]


def server_case(version: int, lock: bool = True) -> dict:
    return next(c for c in CASES["servers"] if (c["version"], c["lock"]) == (version, lock))


def test_v2_on_the_page_does_the_same_passes():
    case, passes = server_case(2), []
    server = v2_swap.AdapterServer(model_of_the_page(), words_of_the_page(), toy.TARGETS)
    for customer in RUN["voices"]:
        server.add(customer, strips_of_the_page(customer))
    server.model.register_forward_hook(lambda *_: passes.append(server.wearing))

    says = [server.answer(customer, QUESTIONS[q]) for _, customer, q in case["asks"]]

    assert says == case["says"]
    assert len(passes) == case["passes"]
    assert server.swaps == case["swaps"]
    assert server.numbers_in_memory() == case["numbers"]


def test_v3_on_the_page_does_the_same_passes():
    case, log, asked = server_case(3), [], []
    tokenizer = words_of_the_page()
    server = v3_batch.BatchServer(model_of_the_page(), tokenizer, toy.TARGETS)
    for customer in RUN["voices"]:
        server.add(customer, strips_of_the_page(customer))
    take = server.take

    def noted(answer, word):
        log[-1].append([asked.index(answer), word])
        take(answer, word)

    server.take = noted
    turn = 0
    while len(asked) < len(case["asks"]) or not all(answer.text.done() for answer in asked):
        for before, customer, q in case["asks"]:
            if before == turn:
                asked.append(server.submit(customer, QUESTIONS[q]))
        log.append(["pass"])
        server.one_pass()
        turn += 1

    assert [entry for entry in log if len(entry) > 1] == case["log"]
    assert [answer.text.result() for answer in asked] == case["says"]
    assert server.passes == case["passes"]
    assert server.numbers_in_memory() == case["numbers"]


def test_without_the_lock_the_voices_mix_in_the_same_way():
    """The first mission. The strips change while other answers are half written."""
    case, tokenizer = server_case(2, lock=False), words_of_the_page()
    server = v2_swap.AdapterServer(model_of_the_page(), tokenizer, toy.TARGETS)
    for customer in RUN["voices"]:
        server.add(customer, strips_of_the_page(customer))
    texts = [list(tokenizer.encode(QUESTIONS[q])) for _, _, q in case["asks"]]

    for what, *more in case["log"]:
        if what == "wear":
            server.wear(more[0])
            continue
        [[ask, word]] = more
        assert next_words(server.model, [texts[ask]], tokenizer.pad_token_id) == [word]
        texts[ask].append(word)

    taught = [RUN["voices"][customer]["answers"][q] for _, customer, q in case["asks"]]
    assert case["says"] != taught


def test_a_new_base_refuses_the_old_strips():
    assert CASES["refused"]
    server = v2_swap.AdapterServer(model_of_the_page(RUN["newer"]), words_of_the_page(), toy.TARGETS)
    with pytest.raises(ValueError, match="another base"):
        server.add("harbour", strips_of_the_page("harbour"))
