"""What the page of this lab shows comes from here: the rules that v1, v2 and v3 learn from
the story, and how many pairs they read for them.

    python scripts/page_run.py --machine "Apple M1 Ultra" > ../../src/live/labs/tokenizer/run.json

The story is learned twice. The first time its last two parts are still missing, so that
visitors can train again with the new ending.
"""

import argparse
import json
import sys
from datetime import date
from pathlib import Path

LAB = Path(__file__).parent.parent
sys.path.insert(0, str(LAB))

from src import BPETokenizer, FastBPETokenizer, GPT2BPETokenizer  # noqa: E402

VOCAB = 400


def learn(text: str) -> dict:
    """`pairs_read` has one number for each rule: the work of the training up to there."""
    v1, v2, v3 = BPETokenizer(), GPT2BPETokenizer(), FastBPETokenizer()
    work = {}
    for name, tokenizer in (("v1", v1), ("v2", v2), ("v3", v3)):
        before = []  # what was read when a rule was learned

        def learn_and_note(pair, new_id, tokenizer=tokenizer, before=before, learn=tokenizer.learn):
            before.append(tokenizer.pairs_read)
            learn(pair, new_id)

        tokenizer.learn = learn_and_note
        tokenizer.train(text, VOCAB)
        # v3 does its work after it has learned a rule: it counts the changed words again
        work[name] = before if name != "v3" else before[1:] + [tokenizer.pairs_read]
    assert list(v2.rules) == list(v3.rules)
    return {
        "letters": len(text),
        "rules": {"v1": [list(p) for p in v1.rules], "v2": [list(p) for p in v2.rules]},
        "pairs_read": work,
        "tokens": {"v1": len(v1.encode(text)), "v2": len(v2.encode(text))},
    }


def run() -> dict:
    story = (LAB / "data" / "sample.txt").read_text(encoding="utf-8")
    without_ending = "\n\n".join(story.split("\n\n")[:-2])
    return {"vocab": VOCAB, "story": story, "books": [learn(without_ending), learn(story)]}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--machine", required=True, help="for example: Apple M1 Ultra")
    machine = parser.parse_args().machine
    made = {"machine": machine, "date": date.today().isoformat(), "command": "python scripts/page_run.py"}
    print(json.dumps({"made": made, **run()}, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
