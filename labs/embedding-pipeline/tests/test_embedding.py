"""
Most tests use a stand-in for the model: its numbers come from the name of the model and the
text, so two models disagree as real ones do, and nothing has to be loaded. The last tests
run the two real models.

    python -m pytest -q
"""

from __future__ import annotations

import sys
import zlib
from pathlib import Path
from queue import Empty

import numpy as np
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src import server
from src.models import BIGGER, SMALL, Model
from src.pipeline import Pipeline
from src.v0_single import OneByOne
from src.v1_batched import Batcher, Memory
from src.v2_versioned import NotReady, Versioned, WrongModel, distance, shared_neighbours


class FakeModel:
    def __init__(self, name: str = "old"):
        self.name = name
        self.runs: list[list[str]] = []  # the texts of every run

    def encode(self, texts: list[str]) -> np.ndarray:
        self.runs.append(list(texts))
        rows = [np.random.default_rng(zlib.crc32(f"{self.name}|{text}".encode())).normal(size=8) for text in texts]
        return np.stack([row / np.linalg.norm(row) for row in rows])

    def tokens(self, texts: list[str]) -> int:
        return sum(len(text.split()) for text in texts)


TEXTS = [f"text {n}" for n in range(6)]


# ---------------------------------------------------------------- v0 and v1


def test_v0_runs_the_model_once_for_each_text():
    model = FakeModel()
    assert OneByOne(model).embed(TEXTS).shape == (6, 8)
    assert [len(run) for run in model.runs] == [1] * 6


def test_a_full_tray_leaves_and_the_rest_takes_the_next():
    model = FakeModel()
    batcher = Batcher(model, Memory(), tray_size=4, max_wait=0)
    promises = [batcher.submit(text) for text in TEXTS]  # all wait before the worker starts
    batcher.start()
    for promise in promises:
        promise.result(timeout=5)
    batcher.stop()
    assert [len(run) for run in model.runs] == [4, 2]


def test_every_text_gets_its_own_vector():
    batcher = Batcher(FakeModel(), Memory()).start()
    assert np.allclose(batcher.embed(TEXTS), FakeModel().encode(TEXTS))
    batcher.stop()


def test_a_text_seen_before_needs_no_run():
    model = FakeModel()
    batcher = Batcher(model, Memory()).start()
    first = batcher.embed(["hello"])
    again = batcher.embed(["hello"])
    batcher.stop()
    assert np.allclose(first, again)
    assert len(model.runs) == 1
    assert batcher.memory.hits == 1


def test_two_models_do_not_share_what_the_memory_keeps():
    memory = Memory()
    old = Batcher(FakeModel("old"), memory).start()
    new = Batcher(FakeModel("new"), memory).start()
    assert not np.allclose(old.embed(["hello"]), new.embed(["hello"]))
    old.stop()
    new.stop()


def test_a_full_memory_lets_the_longest_unused_text_go():
    memory = Memory(size=2)
    for text in ("a", "b"):
        memory.put("m", text, np.ones(2))
    memory.get("m", "a")  # "a" was used now, "b" is the older one
    memory.put("m", "c", np.ones(2))
    assert memory.get("m", "b") is None
    assert memory.get("m", "a") is not None


def test_a_failed_run_tells_everybody_on_the_tray():
    model = FakeModel()
    model.encode = lambda texts: (_ for _ in ()).throw(RuntimeError("out of memory"))
    batcher = Batcher(model, Memory()).start()
    with pytest.raises(RuntimeError, match="out of memory"):
        batcher.embed(["a", "b"])
    batcher.stop()


class Clock:
    """A queue of texts that arrive at given times, and the time, both made up."""

    def __init__(self, *arrivals: float):
        self.now = 0.0
        self.arrivals = list(arrivals)

    def get(self, timeout: float | None = None):
        if not self.arrivals or (timeout is not None and self.arrivals[0] > self.now + timeout):
            self.now += timeout or 0
            raise Empty
        self.now = max(self.now, self.arrivals.pop(0))
        return "a text", None


def test_a_tray_that_is_not_full_leaves_when_its_time_is_over():
    clock = Clock(0.000, 0.002, 0.004, 0.007)
    batcher = Batcher(FakeModel(), Memory(), tray_size=8, max_wait=0.005, clock=lambda: clock.now)
    batcher.jobs = clock
    assert len(batcher.fill_tray()) == 3  # the fourth text came 2 ms too late
    assert clock.now == pytest.approx(0.005)


# ---------------------------------------------------------------- v2


@pytest.fixture
def pipeline():
    made = Pipeline(load=FakeModel, model=SMALL)
    for n, text in enumerate(TEXTS):
        made.store.add(f"d{n}", text)
    yield made
    made.stop()


def test_an_index_refuses_numbers_of_another_model(pipeline):
    store = pipeline.store
    with pytest.raises(WrongModel):
        store.live.search(BIGGER, np.ones(8))


def test_the_old_index_answers_while_the_new_one_fills(pipeline):
    store = pipeline.store
    before = store.search("text 3")
    pipeline.upgrade(BIGGER)
    assert store.fill(at_most=2) == 4
    assert store.live.model == SMALL
    assert store.search("text 3") == before
    assert before[0][0] == "d3"


def test_the_switch_waits_for_the_last_document(pipeline):
    store = pipeline.store
    pipeline.upgrade(BIGGER)
    store.fill(at_most=5)
    with pytest.raises(NotReady, match="1 documents"):
        store.switch()
    assert store.live.model == SMALL
    store.fill()
    store.switch()
    assert store.live.model == BIGGER
    assert store.search("text 3")[0][0] == "d3"


def test_a_document_added_during_the_upgrade_is_in_both(pipeline):
    store = pipeline.store
    pipeline.upgrade(BIGGER)
    store.add("late", "a late text")
    assert "late" in store.live.vectors and "late" in store.next.vectors


def test_a_caller_keeps_the_model_it_asked_for_by_name(pipeline):
    store = pipeline.store
    name, before = store.embed(["hello"])
    pipeline.upgrade(BIGGER)
    store.fill()
    store.switch()
    assert store.embed(["hello"])[0] == BIGGER
    assert np.allclose(store.embed(["hello"], name)[1], before)


def test_the_same_numbers_are_near_and_keep_their_neighbours():
    vectors = FakeModel().encode([str(n) for n in range(30)])
    assert distance(vectors, vectors) == pytest.approx(0, abs=1e-12)
    assert shared_neighbours(vectors, vectors, k=5) == 1.0
    other = FakeModel("new").encode([str(n) for n in range(30)])
    assert distance(vectors, other) > 0.5
    assert shared_neighbours(vectors, other, k=5) < 0.6


# ---------------------------------------------------------------- the server


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(server, "pipeline", Pipeline(load=FakeModel, model=SMALL))
    with TestClient(server.app) as made:
        yield made


def test_the_answer_names_the_model(client):
    reply = client.post("/embed", json={"texts": ["one", "two"]}).json()
    assert (reply["model"], reply["dimension"], len(reply["embeddings"])) == (SMALL, 8, 2)
    assert client.post("/embed/v0", json={"texts": ["one"]}).json()["model"] == SMALL


def test_the_openai_format(client):
    reply = client.post("/v1/embeddings", json={"input": ["one two", "three"]}).json()
    assert [item["index"] for item in reply["data"]] == [0, 1]
    assert reply["usage"]["total_tokens"] == 3
    assert reply["model"] == SMALL


def test_an_upgrade_over_http(client):
    client.post("/documents", json={"documents": {"a": "alpha", "b": "beta"}})
    assert client.post("/upgrade", json={"model": BIGGER}).json() == {"next": BIGGER, "missing": 2}
    assert client.post("/upgrade/switch").status_code == 409
    assert client.post("/upgrade/fill").json() == {"missing": 0}
    assert client.post("/upgrade/switch").json() == {"live": BIGGER}
    found = client.post("/search", json={"question": "beta"}).json()
    assert found["model"] == BIGGER and found["results"][0]["id"] == "b"


def test_the_server_loads_only_models_it_knows(client):
    assert client.post("/upgrade", json={"model": "some/other"}).status_code == 404
    assert client.post("/embed", json={"texts": ["x"], "model": "some/other"}).status_code == 404


# ---------------------------------------------------------------- the real models


@pytest.fixture(scope="module")
def both():
    try:
        return Model(SMALL, device="cpu"), Model(BIGGER, device="cpu")
    except (ImportError, OSError) as problem:  # no sentence-transformers, or no model on this machine
        pytest.skip(f"the two real models can't be loaded here: {type(problem).__name__}")


SENTENCES = [
    "The dog runs in the park.", "A puppy plays on the grass.", "My cat sleeps on the sofa.",
    "The train leaves at noon.", "The bus is late again.", "A plane lands in the rain.",
    "Bake the bread for an hour.", "The soup needs more salt.", "Fresh rolls in the morning.",
    "The server ran out of memory.", "A database stores the orders.", "The network cable is broken.",
]


def test_the_real_model_gives_vectors_of_length_one(both):
    vectors = both[0].encode(SENTENCES)
    assert vectors.shape == (len(SENTENCES), 384)
    assert np.allclose(np.linalg.norm(vectors, axis=1), 1, atol=1e-5)


def test_two_real_models_have_the_same_shape_and_other_numbers(both):
    small, bigger = (model.encode(SENTENCES) for model in both)
    assert small.shape == bigger.shape
    assert distance(small, bigger) > 0.2
    assert shared_neighbours(small, small, k=3) == 1.0
    assert shared_neighbours(small, bigger, k=3) < 1.0
