"""Quantizes GPT-2 with each version and measures what is left of it.

Needs torch and transformers:  pip install -e '.[gpt2]'

    python scripts/gpt2_quality.py            about a minute
    python scripts/gpt2_quality.py --quick    less text, to see that it runs

The text for the perplexity is the language reference that comes with Python, so
nothing has to be downloaded for it. Another Python version has another text:
compare the versions with each other, not with numbers from somewhere else.
"""

import argparse
import copy
import platform
import sys
import time
from pathlib import Path
from pydoc_data.topics import topics

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.quality import perplexity, quantize_model  # noqa: E402
from src.schemes import VERSIONS, run  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--quick", action="store_true")
    pieces = 1 if parser.parse_args().quick else 8

    from transformers import AutoModelForCausalLM, AutoTokenizer

    model = AutoModelForCausalLM.from_pretrained("gpt2").eval()
    text = "\n\n".join(topics[name] for name in ("execmodel", "exceptions", "import", "objects", "typesmapping"))
    tokens = AutoTokenizer.from_pretrained("gpt2")(text, return_tensors="pt").input_ids
    tokens = tokens[0, : pieces * 1024].reshape(pieces, 1024)
    print(f"Python {platform.python_version()}, {tokens.numel()} tokens of its language reference\n")

    # The attention and MLP matrices of the twelve layers.
    matrices = {
        name: weights.detach().numpy()
        for name, weights in model.named_parameters()
        if weights.ndim == 2 and ".h." in name
    }
    name, extreme = max(matrices.items(), key=lambda item: np.abs(item[1]).max() / item[1].std())
    print(f"The largest weight of {name} is {np.abs(extreme).max() / extreme.std():.0f} times a normal one.\n")

    floats = sum(4 * weights.numel() for weights in model.parameters())
    print(f"{'':8}{'file':>9}{'bits':>7}{'error':>8}{'worst matrix':>14}{'perplexity':>12}{'seconds':>9}")
    print(f"{'floats':8}{floats / 1e6:6.0f} MB{32:7.2f}{0:8.1%}{0:14.1%}{perplexity(model, tokens):12.1f}")
    for version in VERSIONS:
        errors = [run(version, weights).error for weights in matrices.values()]
        small = copy.deepcopy(model)
        start = time.perf_counter()
        size = quantize_model(small, version)
        seconds = time.perf_counter() - start
        print(
            f"{version:8}{size / 1e6:6.0f} MB{32 * size / floats:7.2f}{np.mean(errors):8.1%}{max(errors):14.1%}"
            f"{perplexity(small, tokens):12.1f}{seconds:9.2f}"
        )
    size = quantize_model(model, "v3", keep=())
    print(f"{'v3 all':8}{size / 1e6:6.0f} MB{32 * size / floats:7.2f}{'':22}{perplexity(model, tokens):12.1f}")
    print(f"\nerror: mean of |difference| / |weights| over {len(matrices)} matrices of the layers")
    print("v3 all: the tables for the words and the places are quantized too")


if __name__ == "__main__":
    main()
