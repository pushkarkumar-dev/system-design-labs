"""Texts that GPT-2 has written before, so that the demo, the tests and the page need no model.

    python -m src.texts --machine "the name of this machine"

lets GPT-2 write them again (about 500 MB to download the first time). Every text goes on from
the prompt to the first full stop, always with the most likely token. How long that takes,
nobody knows before. That is what this lab is about.
"""

from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path
from typing import NamedTuple

FILE = Path(__file__).parent.parent / "data" / "texts.json"
PAGE = Path(__file__).parents[3] / "src" / "live" / "labs" / "llm-inference" / "run.json"
LIMIT = 40

PROMPTS = [
    # the five people of the demo
    "The train to London",
    "Two plus two is",
    "The cat sat on",
    "My dog",
    "To make good coffee, you need",
    # more people for the page
    "An apple a day",
    "If I were a bird,",
    "The secret of a good story is",
    "My favourite food is",
    "The hardest part of climbing a mountain is",
    "The best way to learn",
    "A robot walks into a bar and",
    "The best thing about winter is",
    "The door was open, so",
    "The first thing you should know about bees is",
    "Music is",
    "The sun is",
    "The weather today",
    "A good engineer",
    # and somebody with a long text
    "Dear customer, thank you for your letter. We are very sorry that your new washing machine "
    "arrived with a broken door, and we would like to",
]


class Text(NamedTuple):
    prompt: list[int]
    answer: list[int]
    words: list[str]  # what the tokens look like, for prompt and answer


def load() -> list[Text]:
    return [Text(**text) for text in json.loads(FILE.read_text("utf-8"))["texts"]]


def write(model, tokenizer) -> tuple[list[Text], dict]:
    """One text after the other, with the simplest engine that is fast enough.

    Also what the model keeps for one word, the first one it wrote: K and V in all layers. That is
    64 numbers for each head, and here stands how long this vector is."""
    from .engine import Request
    from .v1_kv_cache import Engine

    [full_stop] = tokenizer.encode(".")
    texts: list[Text] = []
    note: dict = {}
    for prompt in PROMPTS:
        request = Request(tokenizer.encode(prompt), LIMIT, stop=frozenset([full_stop]))
        engine = Engine(model)
        engine.submit(request)
        engine.run()
        words = [tokenizer.decode([token]) for token in request.text]
        texts.append(Text(request.prompt, request.answer, words))
        if not note:
            slot = len(request.prompt)  # in v1 token number p lies in slot number p
            k, v = (
                [[round(x, 2) for x in layer] for layer in model.memory[:, side, slot].norm(dim=-1).tolist()]
                for side in (0, 1)
            )
            note = {"word": words[slot], "k": k, "v": v}
    return texts, note


def write_wrong(model, tokenizer, texts: list[Text]) -> dict[int, list[str]]:
    """What GPT-2 writes when somebody takes the line `request.cached = 0` out of v3. That is a
    mission on the page.

    Everybody comes at once, and the memory is small. Whoever is sent back gets other blocks later,
    and takes the K and V in them for its own. Returns the words from then on, for each text."""
    from .engine import Request
    from .v3_continuous import Engine

    sent_back: dict[Request, int] = {}

    class WithoutTheLine(Engine):
        def preempt(self, request: Request) -> None:
            cached = request.cached
            super().preempt(request)
            request.cached = cached
            sent_back.setdefault(request, len(request.answer))

    engine = WithoutTheLine(model, seats=4, block=4)
    requests = [Request(t.prompt, 20, stop=frozenset(t.answer[-1:] if t.words[-1] == "." else [])) for t in texts]
    for request in requests:
        engine.submit(request)
    engine.run()
    return {
        i: [tokenizer.decode([token]) for token in request.answer[sent_back[request] :]]
        for i, request in enumerate(requests)
        if request in sent_back
    }


def save(texts: list[Text], wrong: dict[int, list[str]], note: dict, made: dict) -> None:
    """For the lab with the numbers of the tokens. For the page only the words, it has no tokenizer."""
    page = [{"prompt": len(t.prompt), "stops": t.words[-1] == ".", "words": t.words} for t in texts]
    for i, words in wrong.items():
        page[i]["wrong"] = words
    for file, rows in (FILE, [t._asdict() for t in texts]), (PAGE, page):
        if file.parent.exists():
            lines = ",\n".join("    " + json.dumps(row, ensure_ascii=False) for row in rows)
            head = json.dumps(made, indent=2)[:-2]
            last = json.dumps(note, ensure_ascii=False)
            file.write_text(f'{head},\n  "texts": [\n{lines}\n  ],\n  "note": {last}\n}}\n', "utf-8")


def main() -> None:
    from .model import Gpt2, load as load_model

    parser = argparse.ArgumentParser(description="Let GPT-2 write the texts of the demo again.")
    parser.add_argument("--machine", default="", help="the name that stands next to the texts")
    args = parser.parse_args()
    model, tokenizer = load_model()
    texts, note = write(model, tokenizer)
    # The long text would need the whole small memory for itself, so it does not take part.
    wrong = write_wrong(Gpt2(model.weights, model.heads, slots=48), tokenizer, texts[:-1])
    command = "python -m src.texts" + (f' --machine "{args.machine}"' if args.machine else "")
    save(texts, wrong, note, {
        "model": "gpt2, on the CPU",
        "machine": args.machine or "not named",
        "date": date.today().isoformat(),
        "command": command,
    })
    print(f"{len(texts)} texts are in {FILE.name}")


if __name__ == "__main__":
    main()
