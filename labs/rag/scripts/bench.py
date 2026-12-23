"""Quality and speed of the versions on public questions.

    python scripts/bench.py --machine "name of the machine, memory" > bench-results.json

SciFact and NFCorpus belong to BEIR: a few thousand documents each, about 300 questions, and
people have marked which documents answer which question. The first run downloads both into
--cache. No language model is needed, only the search is measured.

Two setups are measured. The rows that end in "setup of 2026-10-11" are cut and counted the way
the lab did it when the numbers on the site were measured: passages of 2,048 letters with 200 of
overlap, words split at spaces with single letters dropped, and a word list that names 20
passages even when their score is 0. The other rows are the lab as it is now. Both use the
same dense search, the same vote and the same two models.
"""

from __future__ import annotations

import argparse
import datetime
import io
import json
import math
import os
import platform
import re
import socket
import statistics
import subprocess
import sys
import time
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable, NamedTuple

import numpy as np
import requests
from rank_bm25 import BM25Okapi

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src import v0_naive as v0
from src import v1_hybrid as v1
from src import v2_rerank as v2
from src.library import Found, Library, Passage
from src.models import Models

SOURCE = "https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/{name}.zip"
FILES = {"corpus.jsonl": "corpus.jsonl", "queries.jsonl": "queries.jsonl", "qrels/test.tsv": "test.tsv"}

Find = Callable[[Library, str, int], list[Found]]


class Asked(NamedTuple):
    text: str
    right: dict[int, int]  # the number of a document -> how well it answers, 1 or 2


def say(text: str) -> None:
    print(text, file=sys.stderr, flush=True)


def load(name: str, cache: Path) -> tuple[list[tuple[str, str]], list[Asked]]:
    folder = cache / name
    if not folder.exists():
        say(f"downloading {name}")
        with urllib.request.urlopen(SOURCE.format(name=name), timeout=120) as reply:
            packed = zipfile.ZipFile(io.BytesIO(reply.read()))
        folder.mkdir(parents=True)
        for inside, outside in FILES.items():
            (folder / outside).write_bytes(packed.read(f"{name}/{inside}"))
    documents, number = [], {}
    for line in (folder / "corpus.jsonl").read_text().splitlines():
        row = json.loads(line)
        number[row["_id"]] = len(documents)
        documents.append((row.get("title", ""), row["text"]))
    texts = {row["_id"]: row["text"] for row in map(json.loads, (folder / "queries.jsonl").read_text().splitlines())}
    right: dict[str, dict[int, int]] = {}
    for line in (folder / "test.tsv").read_text().splitlines()[1:]:
        question, document, score = line.split("\t")
        if int(score) > 0:
            right.setdefault(question, {})[number[document]] = int(score)
    return documents, [Asked(texts[question], documents_) for question, documents_ in right.items()]


# ---------------------------------------------------------------- the setup of 2026-10-11


def cut_by_letters(text: str, size: int = 2048, overlap: int = 200) -> list[str]:
    """Pieces of 2,048 letters that overlap, ended at the end of a sentence when one is close."""
    text, pieces, start = text.strip(), [], 0
    while start < len(text):
        end = start + size
        if end < len(text):
            ends = [found.end() for found in re.finditer(r"[.!?]\s", text[start + int(size * 0.8) : end])]
            if ends:
                end = start + int(size * 0.8) + ends[-1]
        if text[start:end].strip():
            pieces.append(text[start:end].strip())
        if end >= len(text):
            break
        start += max(1, (end - start) - overlap)
    return pieces


def at_spaces(text: str) -> list[str]:
    """What stands between two spaces, so "fsync," and "fsync" are two words."""
    return [word for word in text.lower().split() if len(word) > 1]


def without_marks(text: str) -> list[str]:
    return [word for word in re.findall(r"\w+", text.lower()) if len(word) > 1]


def library_of_then(documents: list[tuple[str, str]], models: Models) -> Library:
    library = Library(models)
    library.passages = [
        Passage(number, piece)
        for number, (title, text) in enumerate(documents)
        for piece in cut_by_letters(f"{title} {text}".strip())
    ]
    library.vectors = models.vectors([passage.text for passage in library.passages])
    library.documents = len(documents)
    return library


def versions_of_then(library: Library) -> dict[str, Find]:
    def words_alone(split: Callable[[str], list[str]]) -> Find:
        bm25 = BM25Okapi([split(passage.text) for passage in library.passages])

        def find(library: Library, question: str, k: int) -> list[Found]:
            scores = bm25.get_scores(split(question))
            best = np.argsort(scores)[::-1][:k]  # a score of 0 keeps its place, as it did then
            return [Found(int(i), float(scores[i])) for i in best]

        return find

    def both(by_words: Find) -> Find:
        def find(library: Library, question: str, k: int) -> list[Found]:
            lists = [v0.find(library, question, v1.CANDIDATES), by_words(library, question, v1.CANDIDATES)]
            return v1.vote(lists)[:k]

        return find

    spaces, marks = words_alone(at_spaces), words_alone(without_marks)
    hybrid = both(spaces)

    def read_again(library: Library, question: str, k: int) -> list[Found]:
        found = hybrid(library, question, v1.CANDIDATES)
        scores = library.models.read(question, [library.text(one) for one in found])
        read = [Found(one.index, float(score)) for one, score in zip(found, scores)]
        return sorted(read, key=lambda one: -one.score)[:k]

    return {
        "dense v0": v0.find,
        "BM25 only, words split at spaces": spaces,
        "BM25 only, \\w+ words": marks,
        "hybrid v1": hybrid,
        "rerank v2": read_again,
        "hybrid with a \\w+ tokenizer": both(marks),
    }


# ---------------------------------------------------------------- the lab as it is now


def split_at_spaces(library: Library) -> Find:
    """v1 with one line changed: the words are what stands between two spaces."""
    bm25 = BM25Okapi([passage.text.lower().split() for passage in library.passages])

    def find(library: Library, question: str, k: int) -> list[Found]:
        scores = bm25.get_scores(question.lower().split())
        best = np.argsort(-scores, kind="stable")[: v1.CANDIDATES]
        by_words = [Found(int(i), float(scores[i])) for i in best if scores[i] > 0]
        return v1.vote([v0.find(library, question, v1.CANDIDATES), by_words])[:k]

    return find


def quality(library: Library, asked: list[Asked], find: Find) -> tuple[np.ndarray, float]:
    """For each question: is a right document among the first three passages? And nDCG@10, the
    number that other people publish, to check that we measure the same thing."""
    hits, gains = [], []
    for question in asked:
        found = [library.passages[one.index].document for one in find(library, question.text, 20)]
        hits.append(any(document in question.right for document in found[:3]))
        order = list(dict.fromkeys(found))[:10]
        gain = sum(question.right.get(one, 0) / math.log2(at + 2) for at, one in enumerate(order))
        best = sum(one / math.log2(at + 2) for at, one in enumerate(sorted(question.right.values(), reverse=True)[:10]))
        gains.append(gain / best)
    return np.array(hits, float), statistics.mean(gains)


def difference(new: np.ndarray, old: np.ndarray) -> str:
    """How much better, and the range in which it would lie with other questions (95 of 100 times)."""
    better = new - old
    draws = np.random.default_rng(0).integers(0, len(better), (10_000, len(better)))
    low, high = np.percentile(better[draws].mean(axis=1), [2.5, 97.5])
    return f"{100 * better.mean():+.1f} points, between {100 * low:+.1f} and {100 * high:+.1f}"


def now(library: Library) -> dict[str, Find]:
    return {
        "v0, by meaning": v0.find,
        "words alone": v1.find_words,
        "v1, both": v1.find,
        "v2, read again": v2.find,
        "v1, words split at spaces": split_at_spaces(library),
    }


def measure_quality(name: str, library: Library, asked: list[Asked], versions: dict[str, Find], setup: str = "") -> list[dict]:
    rows, before = [], {}
    for version, find in versions.items():
        hits, ndcg = quality(library, asked, find)
        before[version] = hits
        note = f"{len(asked)} questions, {len(library.passages)} passages, nDCG@10 {ndcg:.3f}"
        for other in ("v0, by meaning", "v1, both", "dense v0", "hybrid v1"):
            if other != version and other in before:
                note += f"; against {other}: {difference(hits, before[other])}"
        metric = f"hit@3 on {name}, {version}{setup}"
        rows.append({"metric": metric, "value": f"{100 * hits.mean():.1f}", "unit": "%", "note": note})
        say(f"{rows[-1]['metric']}: {rows[-1]['value']} % ({note})")
    return rows


def median_ms(work: Callable[[str], object], questions: list[str], rounds: int) -> float:
    for question in questions[:5]:
        work(question)  # the first calls are slow
    times = []
    for _ in range(rounds):
        start = time.perf_counter()
        for question in questions:
            work(question)
        times.append((time.perf_counter() - start) * 1000 / len(questions))
    return statistics.median(times)


def measure_speed(library: Library, questions: list[str], device: str, rounds: int) -> list[dict]:
    models = library.models
    passages = {question: [library.text(one) for one in v1.find(library, question, 20)] for question in questions}
    steps: dict[str, Callable[[str], object]] = {
        "The numbers of one question": lambda question: models.vectors([question]),
        "Search by words": lambda question: v1.find_words(library, question, 20),
        "The second model reads 20 passages": lambda question: models.read(question, passages[question]),
        "find() of v0": lambda question: v0.find(library, question),
        "find() of v1": lambda question: v1.find(library, question),
        "find() of v2": lambda question: v2.find(library, question),
    }
    rows = []
    for name, work in steps.items():
        value = median_ms(work, questions, rounds)
        note = f"median of {rounds} rounds with {len(questions)} questions, {len(library.passages)} passages"
        rows.append({"metric": f"{name} ({device})", "value": f"{value:.3g}", "unit": "ms", "note": note})
        say(f"{rows[-1]['metric']}: {rows[-1]['value']} ms")
    return rows


def measure_speed_of_then(library: Library, questions: list[str], device: str, rounds: int) -> list[dict]:
    versions, models = versions_of_then(library), library.models
    found = {question: [library.text(one) for one in versions["hybrid v1"](library, question, 20)] for question in questions}
    steps: dict[str, Callable[[str], object]] = {
        "Cross-encoder rerank, 20 candidates": lambda question: models.read(question, found[question]),
        "Hybrid retrieve() v1": lambda question: versions["hybrid v1"](library, question, 3),
    }
    rows = []
    for name, work in steps.items():
        value = median_ms(work, questions, rounds)
        note = f"median of {rounds} rounds with {len(questions)} questions, {len(library.passages)} passages"
        rows.append({"metric": f"{name}, setup of 2026-10-11 ({device})", "value": f"{value:.3g}", "unit": "ms", "note": note})
        say(f"{rows[-1]['metric']}: {rows[-1]['value']} ms")
    return rows


def measure_server(documents: list[str], questions: list[str], port: int = 0) -> list[dict]:
    """The real server, with one customer and with ten at once."""
    with socket.socket() as free:
        free.bind(("127.0.0.1", port))  # 0: any free one
        port = free.getsockname()[1]
    command = [sys.executable, "-m", "uvicorn", "src.server:app", "--port", str(port), "--log-level", "warning"]
    server = subprocess.Popen(command, cwd=LAB, env=os.environ)
    url = f"http://127.0.0.1:{port}"
    rows = []
    try:
        for _ in range(120):
            try:
                requests.get(f"{url}/health", timeout=5)
                break
            except requests.ConnectionError:
                time.sleep(0.5)
        requests.post(f"{url}/ingest", json={"documents": documents}, timeout=600).raise_for_status()

        def ask(question: str) -> float:
            start = time.perf_counter()
            requests.post(f"{url}/search", json={"question": question}, timeout=600).raise_for_status()
            return time.perf_counter() - start

        for customers in (1, 10):
            with ThreadPoolExecutor(customers) as crowd:
                start = time.perf_counter()
                waits = list(crowd.map(ask, questions))
                rate = len(questions) / (time.perf_counter() - start)
            note = f"{len(questions)} searches with v3, half of them took less than {1000 * statistics.median(waits):.0f} ms"
            metric = f"POST /search, {customers} at the same time"
            rows.append({"metric": metric, "value": f"{rate:.3g}", "unit": "requests per second", "note": note})
            say(f"{metric}: {rate:.3g} per second ({note})")
    finally:
        server.terminate()
        server.wait()
    return rows


def main() -> None:
    options = argparse.ArgumentParser()
    options.add_argument("--machine", required=True)
    options.add_argument("--sets", default="scifact,nfcorpus")
    options.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "rag-lab-bench")
    options.add_argument("--devices", default="cpu", help="for the speed, for example cpu,mps or cpu,cuda")
    options.add_argument("--questions", type=int, default=50, help="how many for the speed")
    options.add_argument("--rounds", type=int, default=5)
    options.add_argument("--port", type=int, default=0, help="for the server that is measured, 0: any free one")
    given = options.parse_args()

    rows = []
    for name in given.sets.split(","):
        documents, asked = load(name, given.cache)
        models = Models()  # the fastest device, the quality is the same on all
        start = time.perf_counter()
        then = library_of_then(documents, models)
        texts = [f"{title}. {text}".removeprefix(". ") for title, text in documents]
        library = Library(models)
        library.add(texts)
        say(f"{name}: {len(documents)} documents, {len(then.passages)} passages then, {len(library.passages)} now, "
            f"{time.perf_counter() - start:.0f} s")
        rows += measure_quality(name, then, asked, versions_of_then(then), ", setup of 2026-10-11")
        rows += measure_quality(name, library, asked, now(library))

    questions = [one.text for one in asked[: given.questions]]
    for device in given.devices.split(","):
        for made, measure in ((then, measure_speed_of_then), (library, measure_speed)):
            here = Library(Models(device))
            here.documents, here.passages, here.vectors = made.documents, made.passages, made.vectors
            rows += measure(here, questions, device, given.rounds)
    rows += measure_server(texts[:1000], questions, given.port)

    software = f"Python {platform.python_version()}, {platform.system()} {platform.release()}"
    command = f"python scripts/bench.py --sets {given.sets} --devices {given.devices} --rounds {given.rounds}"
    head = {"hardware": given.machine, "date": datetime.date.today().isoformat(), "command": command, "software": software}
    print(json.dumps({**head, "benchmarks": rows}, indent=2))


if __name__ == "__main__":
    main()
