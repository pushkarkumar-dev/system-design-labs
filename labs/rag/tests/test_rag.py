"""
Two kinds of tests. Most use small stand-ins for the two models, so that they are quick and
say exactly what the code does. The last group runs the real models on the handbook, and is
skipped on a machine that does not have them. tests/test_page.py checks the lab's page.

    python -m pytest -q
"""

from __future__ import annotations

import inspect
import json
import sys
from pathlib import Path

import numpy as np
import pytest
import requests
from fastapi.testclient import TestClient

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))
sys.path.insert(0, str(LAB / "scripts"))

import bench

from src import answer, eval, server, v0_naive, v1_hybrid, v2_rerank, v3_silence
from src.library import Found, Library, cut
from src.models import Models

# words that mean the same for the stand-in; "e-47" and "e-21" are both only "a message"
MEANINGS = {
    "dog": 0, "dogs": 0, "puppy": 0,
    "wash": 1, "washing": 1, "laundry": 1,
    "message": 2, "error": 2, "e": 2,
    "boat": 3, "canoe": 3,
}


class FakeModels:
    window = 20

    def size(self, text: str) -> int:
        return len(text.split())

    def vectors(self, texts: list[str]) -> np.ndarray:
        rows = np.full((len(texts), 5), 1e-3, dtype=np.float32)
        for row, text in zip(rows, texts):
            for word in v1_hybrid.words(text):
                row[MEANINGS.get(word, 4)] += 1 if word in MEANINGS else 0
        return rows / np.linalg.norm(rows, axis=1, keepdims=True)

    def read(self, question: str, texts: list[str]) -> np.ndarray:
        asked = set(v1_hybrid.words(question))
        return np.array([10 * len(asked & set(v1_hybrid.words(text))) - 25 for text in texts])


HANDBOOK = [
    "Dogs are welcome on a leash.",
    "The washing machine stands behind the showers.",
    "Message E-21 on the machine: no water comes in.",
    "Message E-47 on the machine: the drum is too full.",
    "You can rent a canoe at the pier.",
]


@pytest.fixture
def library() -> Library:
    made = Library(FakeModels())
    made.add(HANDBOOK)
    return made


def texts(library: Library, found: list[Found]) -> list[str]:
    return [library.text(one) for one in found]


# ---------------------------------------------------------------- cutting


def size(text: str) -> int:
    return len(text.split())


def test_passages_hold_whole_sentences_and_fit():
    document = "One two three. Four five six. Seven eight nine. Ten eleven twelve."
    passages = cut(document, size, 7)
    assert all(size(passage) <= 7 for passage in passages)
    assert all(passage.endswith(".") for passage in passages)


def test_each_passage_begins_with_the_sentence_before():
    document = "A canoe can be rented. It costs 6 coins. Ask at the pier."
    first, second = cut(document, size, 10)
    assert first.endswith("It costs 6 coins.")
    assert second.startswith("It costs 6 coins.")


def test_a_sentence_without_end_is_halved():
    passages = cut("word " * 100, size, 12)
    assert passages and all(size(passage) <= 12 for passage in passages)
    assert sum(size(passage) for passage in passages) >= 100


def test_the_end_of_a_long_document_is_in_a_passage_that_the_model_reads():
    long = " ".join(f"Sentence number {n} is here." for n in range(40)) + " The key is under the blue stone."
    library = Library(FakeModels())
    library.add([long])
    assert all(library.models.size(passage.text) <= library.models.window for passage in library.passages)
    assert "blue stone" in library.passages[-1].text


def test_passages_remember_their_document(library: Library):
    library.add(["A new page."])
    assert library.passages[-1].document == len(HANDBOOK)
    assert library.documents == len(HANDBOOK) + 1


# ---------------------------------------------------------------- v0, by meaning


def test_v0_finds_a_word_that_is_not_there(library: Library):
    assert texts(library, v0_naive.find(library, "May I bring my puppy?", 1)) == [HANDBOOK[0]]


def test_v0_cannot_tell_two_codes_apart(library: Library):
    first, second = v0_naive.find(library, "E-47", 2)
    assert first.score == pytest.approx(second.score)
    assert library.text(first) == HANDBOOK[2]  # E-21, which was not asked


def test_an_empty_library_finds_nothing():
    empty = Library(FakeModels())
    for version in (v0_naive, v1_hybrid, v2_rerank, v3_silence):
        assert version.find(empty, "anything") == []


# ---------------------------------------------------------------- v1, two lists


def test_words_ignore_what_stands_around_them():
    assert v1_hybrid.words("(E-47), stopped.") == ["e", "47", "stopped"]


def test_search_by_words_finds_the_code(library: Library):
    best = v1_hybrid.find_words(library, "What does E-47 mean?", 3)[0]
    assert library.text(best) == HANDBOOK[3]


def test_a_passage_without_a_word_of_the_question_gets_no_vote(library: Library):
    assert v1_hybrid.find_words(library, "Puppy?", 20) == []
    by_meaning = v0_naive.find(library, "Puppy?", 3)
    assert [one.index for one in v1_hybrid.find(library, "Puppy?")] == [one.index for one in by_meaning]


def test_two_second_places_beat_one_first_place():
    by_meaning = [Found(1, 0.9), Found(2, 0.8)]
    by_words = [Found(3, 7.0), Found(2, 6.0)]
    votes = v1_hybrid.vote([by_meaning, by_words])
    assert votes[0].index == 2
    assert votes[0].score == pytest.approx(2 / 62)
    assert votes[1].score == pytest.approx(1 / 61)


def test_the_word_index_learns_about_new_documents(library: Library):
    assert v1_hybrid.find_words(library, "sauna", 3) == []
    library.add(["The sauna is warm on Fridays."])
    assert len(v1_hybrid.find_words(library, "sauna", 3)) == 1


# ---------------------------------------------------------------- v2 and v3


def test_v2_orders_by_what_the_second_model_says(library: Library):
    found = v2_rerank.find(library, "Message E-47: the drum is too full?")
    assert library.text(found[0]) == HANDBOOK[3]
    assert [one.score for one in found] == sorted((one.score for one in found), reverse=True)


def test_v2_hands_over_three_passages_even_without_an_answer(library: Library):
    assert len(v2_rerank.find(library, "Is there a golf course?")) == 3


def test_v3_keeps_only_passages_above_the_line(library: Library):
    found = v3_silence.find(library, "Message E-47: the drum is too full?")
    assert found and all(one.score > v3_silence.LINE for one in found)
    assert v3_silence.find(library, "Is there a golf course?") == []


def test_without_a_passage_the_language_model_is_not_asked(monkeypatch):
    monkeypatch.setattr(answer, "ask_model", lambda text: pytest.fail("the model was asked"))
    assert answer.answer("Is there a golf course?", []) == answer.NOTHING


def test_the_prompt_numbers_the_passages():
    assert answer.prompt("Why?", ["a", "b"]) == "[1] a\n\n[2] b\n\nQuestion: Why?"


# ---------------------------------------------------------------- the server


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(server, "library", Library(FakeModels()))
    client = TestClient(server.app)
    assert client.post("/ingest", json={"documents": HANDBOOK}).json() == {"passages_added": 5, "passages": 5}
    return client


def test_search_says_which_document_and_how_well(client):
    reply = client.post("/search", json={"question": "Message E-47, the drum is full?"}).json()
    assert reply["version"] == "v3"
    assert reply["passages"][0]["document"] == 3
    assert reply["passages"][0]["score"] > 0


def test_a_model_that_is_down_is_an_error_and_not_an_answer(client, monkeypatch):
    def down(*args, **kwargs):
        raise requests.ConnectionError("closed")

    monkeypatch.setattr(requests, "post", down)
    reply = client.post("/query", json={"question": "Message E-47, the drum is full?"})
    assert reply.status_code == 502


def test_query_without_a_passage_does_not_need_the_model(client, monkeypatch):
    monkeypatch.setattr(requests, "post", lambda *a, **k: pytest.fail("the model was asked"))
    reply = client.post("/query", json={"question": "Is there a golf course?"}).json()
    assert reply["answer"] == answer.NOTHING


def test_unknown_versions_are_refused(client):
    assert client.post("/search", json={"question": "x", "version": "v9"}).status_code == 422


def test_the_searching_handlers_are_plain_functions():
    """With "async def" one search would block everybody, /health too."""
    assert not inspect.iscoroutinefunction(server.search)
    assert not inspect.iscoroutinefunction(server.query)


# ---------------------------------------------------------------- the bench script


def test_the_setup_of_the_measured_rows_has_not_changed():
    text = "A sentence about fsync, and fsync. " * 100  # 3,500 letters
    first, second = bench.cut_by_letters(text)
    assert 1600 < len(first) <= 2048 and first.endswith(".")
    assert text.strip().endswith(second) and first[-150:] in second  # they overlap by 200 letters
    assert bench.at_spaces("Fsync, a fsync.") == ["fsync,", "fsync."]
    assert bench.without_marks("Fsync, a fsync.") == ["fsync", "fsync"]


def test_the_bench_runs_on_a_few_made_up_documents(tmp_path, monkeypatch, capsys):
    folder = tmp_path / "scifact"  # it is there, so nothing is downloaded
    folder.mkdir()
    corpus = [{"_id": str(at), "title": "Note", "text": text} for at, text in enumerate(HANDBOOK)]
    asked = [{"_id": "q1", "text": "Is my puppy welcome?"}, {"_id": "q2", "text": "Message E-47, what now?"}]
    (folder / "corpus.jsonl").write_text("\n".join(map(json.dumps, corpus)))
    (folder / "queries.jsonl").write_text("\n".join(map(json.dumps, asked)))
    (folder / "test.tsv").write_text("query-id\tcorpus-id\tscore\nq1\t0\t1\nq2\t3\t1\n")
    monkeypatch.setattr(bench, "Models", lambda device=None: FakeModels())
    monkeypatch.setattr(bench, "measure_server", lambda documents, questions, port: [])  # it needs the real models
    command = ["bench.py", "--machine", "a test", "--sets", "scifact", "--cache", str(tmp_path), "--rounds", "1"]
    monkeypatch.setattr(sys, "argv", command)

    bench.main()

    report = json.loads(capsys.readouterr().out)
    rows = {row["metric"]: row["value"] for row in report["benchmarks"]}
    for version in ("dense v0", "hybrid v1", "rerank v2", "hybrid with a \\w+ tokenizer"):
        assert f"hit@3 on scifact, {version}, setup of 2026-10-11" in rows
    assert rows["hit@3 on scifact, v2, read again"] == "100.0"
    assert "Cross-encoder rerank, 20 candidates, setup of 2026-10-11 (cpu)" in rows


# ---------------------------------------------------------------- the real models on the handbook


@pytest.fixture(scope="module")
def handbook() -> Library:
    models = Models("cpu")
    try:
        models.embedder, models.reader
    except Exception as missing:
        pytest.skip(f"the two models are not on this machine: {type(missing).__name__}")
    library = Library(models)
    library.add(eval.handbook())
    return library


def asked(text: str) -> eval.Question:
    return next(one for one in eval.questions() if one.text == text)


def test_every_question_points_to_exactly_one_paragraph():
    for question in eval.questions():
        assert not question.right or sum(question.right in part for part in eval.handbook()) == 1


def test_no_passage_is_longer_than_the_embedder_reads(handbook: Library):
    assert all(handbook.models.size(p.text) <= handbook.models.window for p in handbook.passages)


def test_the_end_of_every_passage_reaches_its_numbers(handbook: Library):
    """Change the last words of a passage. When its numbers stay the same, the model never read them."""
    texts = [passage.text for passage in handbook.passages]
    changed = [text.rsplit(" ", 6)[0] + " The password is purple elephant." for text in texts]
    alike = np.sum(handbook.models.vectors(texts) * handbook.models.vectors(changed), axis=1)
    assert alike.max() < 0.9999


def test_search_by_meaning_misses_a_code_that_words_find(handbook: Library):
    question = asked("What does E-47 mean?")
    assert eval.place(handbook, "v0", question) is None
    assert eval.place(handbook, "v1", question) == 1


def test_the_second_model_puts_the_right_passage_first(handbook: Library):
    assert eval.place(handbook, "v2", asked("The washing machine shows E-21, what do I do?")) == 1


def test_only_v3_is_quiet_when_the_handbook_does_not_say(handbook: Library):
    question = "Do you have a swimming pool?"
    assert len(v2_rerank.find(handbook, question)) == 3
    assert v3_silence.find(handbook, question) == []
