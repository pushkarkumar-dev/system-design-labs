"""Reads and writes tokenizer.json, the file format of the Hugging Face library.

The file is the contract between the training and everybody who uses the model:
the same text has to get the same numbers everywhere.

JSON holds text and not bytes. So GPT-2 gives every byte a letter that can be
printed: a space becomes "Ġ", and " dog" is written as "Ġdog".
"""

from __future__ import annotations

import json


def byte_letters() -> list[str]:
    """The letter for each byte, as in OpenAI's encoder.py."""
    letters = []
    spare = 256
    for byte in range(256):
        if 33 <= byte <= 126 or 161 <= byte <= 172 or 174 <= byte <= 255:
            letters.append(chr(byte))
        else:  # a space, a line break, a control character
            letters.append(chr(spare))
            spare += 1
    return letters


LETTERS = byte_letters()
BYTE_LEVEL = {
    "type": "ByteLevel",
    "add_prefix_space": False,
    "trim_offsets": True,
    "use_regex": True,  # cut into words with the pattern of GPT-2
}


def write(path: str, vocab: dict[int, bytes], rules: list[tuple[int, int]]) -> None:
    text = {i: "".join(LETTERS[b] for b in data) for i, data in vocab.items()}
    data = {
        "version": "1.0",
        "truncation": None,
        "padding": None,
        "added_tokens": [],
        "normalizer": None,
        "pre_tokenizer": BYTE_LEVEL,
        "post_processor": None,
        "decoder": BYTE_LEVEL,
        "model": {
            "type": "BPE",
            "dropout": None,
            "unk_token": None,
            "continuing_subword_prefix": None,
            "end_of_word_suffix": None,
            "fuse_unk": False,
            "vocab": {text[i]: i for i in sorted(text)},
            "merges": [f"{text[left]} {text[right]}" for left, right in rules],
        },
    }
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)


def read(path: str) -> list[tuple[int, int]]:
    """The merge rules of a file that write() made, the first one learned first."""
    with open(path, encoding="utf-8") as f:
        model = json.load(f)["model"]
    ids = model["vocab"]
    if [ids[letter] for letter in LETTERS] != list(range(256)):
        raise ValueError("this file numbers its bytes in another way than this lab")
    rules = []
    for new_id, rule in enumerate(model["merges"], start=256):
        left, right = rule.split(" ")
        if ids[left + right] != new_id:
            raise ValueError(f"rule {rule!r} does not have the number {new_id}")
        rules.append((ids[left], ids[right]))
    return rules
