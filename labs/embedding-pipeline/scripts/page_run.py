"""The data of the lab's page: 36 short sentences and 20 questions, through two real models.

    python scripts/page_run.py --machine "name of the machine"

It writes src/live/labs/embedding-pipeline/run.json: where each sentence stands on a flat map of
each model, and how close every question is to every sentence. No speed is measured.

One thing is a stand-in. all-MiniLM-L6-v2 and all-MiniLM-L12-v2 are close relatives, and the page
needs a new model that has nothing to do with the old one, as a model of another maker would.
So across the two maps the numbers of L12 are first turned by one fixed random rotation. Inside
the new map nothing changes: who is close to whom there is what L12 says.
"""

from __future__ import annotations

import argparse
import datetime
import json
import sys
from pathlib import Path

import numpy as np

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src.models import BIGGER, SMALL, Model

OUT = LAB.parent.parent / "src/live/labs/embedding-pipeline/run.json"
PETS, TRAVEL, FOOD, COMPUTERS, MONEY = range(5)

# the sentence, a word or two for the picture, the topic
TEXTS = [
    ("A puppy plays on the grass.", "puppy", PETS),
    ("The train leaves at noon.", "train", TRAVEL),
    ("Bake the bread for an hour.", "bread", FOOD),
    ("The server ran out of memory.", "server", COMPUTERS),
    ("The bank raised the interest rate.", "bank", MONEY),
    ("My cat sleeps on the sofa.", "cat", PETS),
    ("Our flight was delayed by rain.", "flight", TRAVEL),
    ("The soup needs more salt.", "soup", FOOD),
    ("A database stores the orders.", "orders", COMPUTERS),
    ("I forgot to pay my rent.", "rent", MONEY),
    ("Kittens need food often.", "kittens", PETS),
    ("I lost my passport at the airport.", "passport", TRAVEL),
    ("Chop the onions very finely.", "onions", FOOD),
    ("The network cable is broken.", "cable", COMPUTERS),
    ("Save a little money each month.", "savings", MONEY),
    ("The dog chases a red ball.", "dog, ball", PETS),
    ("The bus stops near the school.", "bus", TRAVEL),
    ("Boil the rice in water.", "rice", FOOD),
    ("The website loads very slowly.", "website", COMPUTERS),
    ("The shop gives a discount today.", "discount", MONEY),
    ("A rabbit hides in the hay.", "rabbit", PETS),
    ("Book a hotel by the sea.", "hotel", TRAVEL),
    ("This cake is too sweet.", "cake", FOOD),
    ("My laptop battery drains fast.", "battery", COMPUTERS),
    ("Your card payment was declined.", "card", MONEY),
    ("The parrot says hello.", "parrot", PETS),
    ("The ferry crosses the river.", "ferry", TRAVEL),
    ("Fresh rolls in the morning.", "rolls", FOOD),
    ("Restart the app after the update.", "update", COMPUTERS),
    ("Taxes are due next week.", "taxes", MONEY),
]
# written while the new map is being filled
LATE = [
    ("The goldfish swims in a bowl.", "goldfish", PETS),
    ("We rented a car for the holiday.", "car", TRAVEL),
    ("Add two eggs to the pancake mix.", "eggs", FOOD),
    ("The printer is out of ink.", "printer", COMPUTERS),
    ("My salary arrives on Friday.", "salary", MONEY),
    ("The horse eats an apple.", "horse", PETS),
]
# the question, and the number of the sentence that answers it (LATE goes on from 30)
QUESTIONS = [
    ("Where is my dog?", 0),
    ("When does the train go?", 1),
    ("How long does bread take?", 2),
    ("The computer ran out of space.", 3),
    ("How do I save money?", 14),
    ("My kitten is hungry.", 10),
    ("The plane is late.", 6),
    ("The page will not load.", 18),
    ("I can't find my passport.", 11),
    ("What is there for breakfast?", 27),
    ("Is there a sale?", 19),
    ("When are taxes due?", 29),
    ("The app needs a restart.", 28),
    ("Can I cross the water?", 26),
    ("What lives in the water bowl?", 30),
    ("How do we hire a car?", 31),
    ("What goes into pancakes?", 32),
    ("The printer will not print.", 33),
    ("When do I get paid?", 34),
    ("What does the horse eat?", 35),
]


def places(vectors: np.ndarray, seed: int) -> list[list[float]]:
    """A flat drawing of 384 numbers: texts that are close stand close. Between 0.04 and 0.96."""
    from sklearn.manifold import TSNE

    flat = TSNE(n_components=2, perplexity=6, metric="cosine", init="random", random_state=seed).fit_transform(vectors)
    flat = (flat - flat.min(axis=0)) / (flat.max(axis=0) - flat.min(axis=0))
    return [[round(float(0.04 + 0.92 * x), 3), round(float(0.04 + 0.92 * y), 3)] for x, y in flat]


def rotation(size: int, seed: int) -> np.ndarray:
    q, r = np.linalg.qr(np.random.default_rng(seed).normal(size=(size, size)))
    return q * np.sign(np.diag(r))


def main() -> None:
    options = argparse.ArgumentParser()
    options.add_argument("--machine", required=True)
    options.add_argument("--seed", type=int, default=3)
    given = options.parse_args()

    texts = [t for t, _, _ in TEXTS + LATE]
    asked = [q for q, _ in QUESTIONS]
    old, new = Model(SMALL, device="cpu"), Model(BIGGER, device="cpu")
    a, b = old.encode(texts), new.encode(texts)
    qa, qb = old.encode(asked), new.encode(asked)
    turned = qb @ rotation(qb.shape[1], given.seed)

    def scores(questions: np.ndarray, kept: np.ndarray) -> list[list[float]]:
        return [[round(float(x), 3) for x in row] for row in questions @ kept.T]

    def right(table: list[list[float]]) -> int:
        return sum(int(np.argmax(row) == want) for row, (_, want) in zip(table, QUESTIONS))

    own_a, own_b, cross = scores(qa, a), scores(qb, b), scores(turned, a)
    sibling = scores(qb, a)  # the two real models, not turned: for the text of the page
    found = {"old": right(own_a), "new": right(own_b), "across": right(cross), "relatives": right(sibling)}
    wrong = [q for q, row, rou in zip(asked, own_a, own_b) if np.argmax(row) != np.argmax(rou)]
    print(f"of {len(QUESTIONS)} questions answered as meant: {found}", file=sys.stderr)
    print(f"old and new disagree on: {wrong}", file=sys.stderr)

    run = {
        "machine": given.machine,
        "date": datetime.date.today().isoformat(),
        "command": f'python scripts/page_run.py --machine "{given.machine}"',
        "models": [SMALL, BIGGER],
        "size": int(a.shape[1]),
        "texts": [[t, short, topic] for t, short, topic in TEXTS + LATE],
        "late": len(LATE),
        "questions": [[q, want] for q, want in QUESTIONS],
        "found": found,
        "places": [places(a, given.seed), places(b, given.seed)],
        "scores": {"old": own_a, "new": own_b, "across": cross},
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(run, separators=(",", ":")) + "\n")
    print(f"wrote {OUT.relative_to(LAB.parent.parent)}: {OUT.stat().st_size:,} bytes", file=sys.stderr)


if __name__ == "__main__":
    main()
