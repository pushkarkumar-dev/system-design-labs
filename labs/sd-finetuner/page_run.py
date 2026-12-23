"""Runs the four versions once and writes what the page of this lab shows.

  python page_run.py --machine "<name of this machine>"

It writes src/live/labs/sd-finetuner/run.json: the base model, the five pictures
of the dog, where the pictures land after 25, 50, 100, 200 and 400 steps, how
much every weight of the two middle layers has moved, and the sizes of the files.
"""

import argparse
import base64
import datetime
import json
import tempfile
from pathlib import Path

import torch

from src import v0_finetune, v1_rare_word, v2_prior, v3_lora
from src.base import FILE, base_model
from src.diffusion import draw
from src.world import your_pictures

OUT = Path(__file__).parents[2] / "src" / "live" / "labs" / "sd-finetuner" / "run.json"
VERSIONS = [v0_finetune, v1_rare_word, v2_prior, v3_lora]
STEPS = [25, 50, 100, 200, 400]
CAPTIONS = {"sks": "a sks dog", "dog": "a dog", "cat": "a cat"}
MIDDLE = ["hidden.0", "hidden.1"]
DOTS = 48
BENS = torch.tensor([0.0, -0.9])


def dots(model) -> dict[str, list[float]]:
    return {
        key: [round(number, 3) for number in draw(model, caption, DOTS).flatten().tolist()]
        for key, caption in CAPTIONS.items()
    }


def weight_of(model, name: str) -> torch.Tensor:
    layer = model.get_submodule(name)
    return layer.base.weight if isinstance(layer, v3_lora.Strips) else layer.weight


def moved(base, model) -> dict:
    """How far each weight of the middle layers has moved, in one byte each."""
    changes = torch.cat([
        (weight_of(model, name) - weight_of(base, name)).detach().abs().flatten() for name in MIDDLE
    ])
    most = changes.max().item()
    numbers = (changes / most * 255).round() if most else changes
    return {
        "most": round(most, 4),
        "mean": round(changes.mean().item(), 5),
        "numbers": base64.b64encode(numbers.byte().numpy().tobytes()).decode(),
    }


def rex(base) -> dict:
    """Ben's dog, taught with strips of its own. His pictures lie between the dogs and the cats."""
    photos = BENS + 0.05 * torch.randn(5, 2, generator=torch.Generator().manual_seed(6))
    model = v3_lora.teach(base, photos)
    return {"photos": [[round(number, 4) for number in picture] for picture in photos.tolist()], "dots": dots(model)}


def sizes(base) -> dict:
    model = v3_lora.teach(base, your_pictures())
    learn, everything = v3_lora.count(model)
    with tempfile.TemporaryDirectory() as folder:
        strips, whole = Path(folder) / "dog.pt", Path(folder) / "model.pt"
        v3_lora.save(model, strips)
        torch.save(base.state_dict(), whole)
        return {
            "strips_bytes": strips.stat().st_size,
            "model_bytes": whole.stat().st_size,
            "strips_numbers": learn,
            "model_numbers": everything - learn,
            "sd15_numbers_rank4": v3_lora.numbers_for_sd15(4),
        }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--machine", required=True)
    options = parser.parse_args()
    torch.set_num_threads(1)
    base = base_model()
    versions = []
    for version in VERSIONS:
        shots, last = {}, None
        for steps in STEPS:
            # Without a fading step size, a training of 50 steps is the first 50 steps of one of 400.
            last = version.teach(base, your_pictures(), steps=steps)
            shots[str(steps)] = dots(last)
        versions.append({"dots": shots, "moved": moved(base, last)})
        if version is v3_lora:
            versions[-1]["strips"] = {
                part: [[round(number, 3) for number in getattr(layer, part).flatten().tolist()]
                       for layer in v3_lora.strips_of(last).values()]
                for part in ("A", "B")
            }
    run = {
        "machine": options.machine,
        "date": datetime.date.today().isoformat(),
        "command": "python page_run.py",
        "base": json.loads(FILE.read_text()),
        "photos": [[round(number, 4) for number in picture] for picture in your_pictures().tolist()],
        "before": dots(base),
        "versions": versions,
        "rex": rex(base),
        "sizes": sizes(base),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(run, separators=(",", ":")) + "\n")
    print(f"wrote {OUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
