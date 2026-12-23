"""Writes what the page of this lab shows of GPT-2: src/live/labs/model-quantizer/run.json.

    python scripts/page_data.py --machine "the name of this machine"

It needs torch, transformers and GPT-2 (pip install -e '.[gpt2]'). It takes a few minutes.

  rows         96 weights in a row, one row from each of many matrices
  giant        96 weights of which one is far larger than the others
  perplexity   as in scripts/gpt2_quality.py: floats, then each version
  texts        how GPT-2 goes on with one sentence, always with the likeliest token
"""

import argparse
import copy
import json
import platform
import sys
from datetime import date
from pathlib import Path
from pydoc_data.topics import topics

import numpy as np

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src.quality import perplexity, quantize_model  # noqa: E402
from src.schemes import VERSIONS  # noqa: E402

PAGE = LAB.parents[1] / "src" / "live" / "labs" / "model-quantizer" / "run.json"
PROMPT = "The lighthouse keeper climbed the stairs because"
NEW_TOKENS = 22
COLUMNS = slice(288, 384)


def calm(row) -> bool:
    """A row that shows one thing at a time: in no group of 32 does the largest weight lie far
    below zero, or have a twin of almost the same size on the other side."""
    for group in row.reshape(-1, 32):
        up, down = group.max(), -group.min()
        if down > 1.17 * up or min(up, down) > 0.92 * max(up, down):
            return False
    return True


def short(row) -> list:
    return [float(str(np.float32(x))) for x in row]


def real_rows(weights: dict) -> list:
    """The first calm row from row 100 on, in two matrices of every layer."""
    rows = []
    for layer in range(12):
        for name in (f"h.{layer}.attn.c_attn.weight", f"h.{layer}.mlp.c_fc.weight"):
            matrix = weights[name]
            for number in range(100, matrix.shape[0]):
                row = matrix[number, COLUMNS]
                spread = np.abs(row).max() / row.std()
                if calm(row) and 2.4 < spread < 3.2:
                    where = f"{name}, row {number}, columns {COLUMNS.start} to {COLUMNS.stop - 1}"
                    rows.append({"layer": layer + 1, "from": where, "weights": short(row)})
                    break
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--machine", default="", help="the name that stands next to the numbers")
    machine = parser.parse_args().machine

    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    model = AutoModelForCausalLM.from_pretrained("gpt2").eval()
    tokenizer = AutoTokenizer.from_pretrained("gpt2")
    weights = {
        name.removeprefix("transformer."): value.detach().numpy().copy()
        for name, value in model.named_parameters()
    }
    text = "\n\n".join(topics[name] for name in ("execmodel", "exceptions", "import", "objects", "typesmapping"))
    tokens = tokenizer(text, return_tensors="pt").input_ids[0, : 8 * 1024].reshape(8, 1024)
    start = tokenizer(PROMPT, return_tensors="pt")

    scores, texts = {}, {}
    for version in ["floats", *VERSIONS]:
        small = model
        if version != "floats":
            small = copy.deepcopy(model)
            quantize_model(small, version)
        scores[version] = round(perplexity(small, tokens), 1)
        with torch.inference_mode():
            written = small.generate(**start, max_new_tokens=NEW_TOKENS, do_sample=False, pad_token_id=50256)
        texts[version] = tokenizer.decode(written[0, start.input_ids.shape[1] :])
        print(f"{version:8}perplexity {scores[version]:8.1f}   {texts[version]!r}", flush=True)

    giant = weights["h.1.mlp.c_proj.weight"][2401, 128:224]
    command = "python scripts/page_data.py" + (f' --machine "{machine}"' if machine else "")
    page = {
        "made": {
            "model": "gpt2, on the CPU",
            "machine": machine or "not named",
            "date": date.today().isoformat(),
            "python": platform.python_version(),
            "command": command,
        },
        "rows": real_rows(weights),
        "giant": {
            "layer": 2,
            "from": "h.1.mlp.c_proj.weight, row 2401, columns 128 to 223",
            "at": int(np.abs(giant).argmax()),
            "weights": short(giant),
        },
        "perplexity": scores,
        "prompt": PROMPT,
        "texts": texts,
    }
    PAGE.parent.mkdir(parents=True, exist_ok=True)
    PAGE.write_text(json.dumps(page, ensure_ascii=False) + "\n", "utf-8")
    print(f"{len(page['rows'])} rows, {PAGE.stat().st_size} bytes")


if __name__ == "__main__":
    main()
