"""Trains everything in this lab from nothing, and writes down what happened.

  python make_weights.py
  python make_weights.py --keep-base     only the controls, on the base that is there
  python make_weights.py --scores        no training: the scores of the run in run.json

It takes about 15 minutes on an Apple graphics chip, and much longer without
one. It writes three files into weights/ (base, outline, depth), and run.json
for the page of this lab: what the training did at a few moments, the noise and
the drawings that the page uses, and the weights of three controls that the
page shows but the lab does not need (random joins, an outline control in the
middle of its training, and one where the copy was set to zero too).

Every random number comes from a fixed seed.
"""

import copy
import json
import platform
import subprocess
import sys
import time
from datetime import date
from pathlib import Path

import torch

from src import v0_base, v1_copy, v3_many
from src.diffusion import draw, pure_noise
from src.model import UNet
from src.training import DRAWINGS, load, pack, save, train_base, train_control
from src.v2_zero import ZeroControl
from src.world import colour_in, depth, floor_in, outline, overlap, paint, scenes, shape, shape_in

RUN = Path(__file__).parent.parent.parent / "src" / "live" / "labs" / "controlnet" / "run.json"
BASE_STEPS = 14_000
STEPS = 4_000
MOMENTS = [100, 200, 800]           # the page can stop the training of the outline control here
SEEN = [0, *MOMENTS, 1_600, STEPS]  # and these moments are scored

# The drawings of the page: what, and where.
MIRA = {"box": (1, 5.0, 5.0, 3.4), "tent": (2, 11.0, 10.0, 3.6), "ball": (0, 10.5, 5.0, 3.2)}


def device() -> str:
    if torch.cuda.is_available():
        return "cuda"
    return "mps" if torch.backends.mps.is_available() else "cpu"


def machine() -> str:
    try:
        return subprocess.check_output(["sysctl", "-n", "machdep.cpu.brand_string"], text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        return platform.processor() or platform.machine()


class Test:
    """200 scenes that no training has seen, always with the same noise."""

    def __init__(self, base):
        self.base = copy.deepcopy(base).to("cpu").requires_grad_(False)
        self.wanted = scenes(200, torch.Generator().manual_seed(12345))
        self.noise = pure_noise(200, seed=1)

    def score(self, parts, mix=v3_many.guess_noise) -> dict:
        """parts: (control, kind, scale). Returns shares between 0 and 1."""
        wanted = self.wanted
        with_drawings = [(control, DRAWINGS[kind](wanted), scale) for control, kind, scale in parts]
        pictures = draw(lambda x, t: mix(self.base, with_drawings, x, t, wanted.words), self.noise)
        fit = (overlap(shape_in(pictures), wanted.shapes > 0.5) > 0.6).float()
        floor = ((floor_in(pictures) - wanted.floors).abs() <= 1).float()
        colour = (colour_in(pictures) == wanted.words).float()
        return {name: round(value.mean().item(), 3) for name, value in
                (("fit", fit), ("floor", floor), ("colour", colour))}


def on_cpu(control):
    return copy.deepcopy(control).to("cpu").eval().requires_grad_(False)


def base_round() -> None:
    data = scenes(12_000, torch.Generator().manual_seed(0))
    torch.manual_seed(0)
    model = UNet().to(device())
    start = time.time()
    train_base(model, data, steps=BASE_STEPS, batch=128, lr=4e-3, seed=1, warmup=200, average=True)
    save(model, "base")
    print(f"base: {BASE_STEPS} steps, {time.time() - start:.0f} s on {device()}", flush=True)


def control_round(base, control, kind, data, on_step=None) -> None:
    start = time.time()
    train_control(base, control, DRAWINGS[kind](data), data,
                  steps=STEPS, batch=64, lr=4e-3, seed=5, on_step=on_step)
    print(f"{kind}: {STEPS} steps, {time.time() - start:.0f} s", flush=True)


def zeroed_too(base) -> ZeroControl:
    """The mistake of the second version of the page's first mission: every weight of the control is zero."""
    control = ZeroControl(base)
    with torch.no_grad():
        for weight in control.parameters():
            weight.zero_()
    return control


def table(run) -> None:
    """The scores of a run: of 200 test pictures, how many have the shape and the floor where they were drawn."""
    scores, of = run["scores"], lambda share: round(share * 200)
    rows = [("the model alone", scores["v0"])]
    rows += [(f"v2, after {int(steps):,} steps", score) for steps, score in scores["v2"].items() if int(steps)]
    rows += [("v1, before the training", scores["v1_before"]), ("v1, after the training", scores["v1_after"]),
             ("the copy set to zero too", scores["dead"]), ("two drawings, added", scores["both"]),
             ("two drawings, averaged", scores["averaged"])]
    print(f"{'of 200 pictures':<28}{'shape':>7}{'floor':>7}")
    for name, score in rows:
        print(f"{name:<28}{of(score['fit']):>7}{of(score['floor']):>7}")


def main() -> None:
    if "--scores" in sys.argv:
        table(json.loads(RUN.read_text()))
        return
    torch.set_num_threads(2)
    if "--keep-base" not in sys.argv:
        base_round()

    base = load(UNet(), "base").requires_grad_(False)     # what the files hold, not what was in memory
    test = Test(base)
    there = copy.deepcopy(base).to(device())
    data = scenes(8_000, torch.Generator().manual_seed(0))
    run = {
        "machine": machine(), "date": date.today().isoformat(),
        "command": " ".join(["python make_weights.py", *sys.argv[1:]]),
        "base_steps": BASE_STEPS, "steps": STEPS,
        "noise": [(pure_noise(1, seed)[0].flatten() * 1000).round().int().tolist() for seed in range(8)],
        "drawings": {}, "snapshots": {}, "scores": {"v0": test.score([])},
    }
    for name, (kind, x, y, radius) in MIRA.items():
        mask = shape(kind, torch.tensor(x), torch.tensor(y), torch.tensor(radius))
        lines = outline(paint(torch.tensor([0]), mask, torch.tensor([12])))
        run["drawings"][name] = {
            "outline": "".join(str(int(v)) for v in lines.flatten()),
            "shape": "".join(str(int(v > 0.5)) for v in mask.flatten()),
        }

    torch.manual_seed(2)
    random = v1_copy.Control(base)
    run["random"] = {name: part for name, part in pack(random).items() if not name.startswith("encoder.")}
    curve = {0: {"fit": test.score([])["fit"]}}

    control = ZeroControl(there).to(device())

    def watch(step, loss):
        if step in SEEN:
            seen = on_cpu(control)
            curve[step] = test.score([(seen, "outline", 1.0)])
            if step in MOMENTS:
                run["snapshots"][str(step)] = pack(seen)
            print(f"  outline after {step}: {curve[step]}", flush=True)

    curve[0] = test.score([(on_cpu(control), "outline", 1.0)])
    control_round(there, control, "outline", data, watch)
    save(control, "outline")
    run["scores"]["v2"] = curve

    control = ZeroControl(there).to(device())
    control_round(there, control, "depth", data)
    save(control, "depth")

    run["scores"]["v1_before"] = test.score([(on_cpu(random), "outline", 1.0)])
    control = copy.deepcopy(random).to(device())
    control_round(there, control, "outline", data)
    run["scores"]["v1_after"] = test.score([(on_cpu(control), "outline", 1.0)])

    control = zeroed_too(there).to(device())
    control_round(there, control, "outline", data)
    run["dead"] = {name: part for name, part in pack(control).items() if name.startswith("joins.") and name.endswith("bias")}
    run["moved"] = sorted({name.split(".")[0] + "." + name.split(".")[-1] for name, weight in control.state_dict().items() if weight.abs().sum() > 0})
    run["scores"]["dead"] = test.score([(on_cpu(control), "outline", 1.0)])

    outline_control = load(ZeroControl(base), "outline").requires_grad_(False)
    depth_control = load(ZeroControl(base), "depth").requires_grad_(False)
    both = [(outline_control, "outline", 1.0), (depth_control, "depth", 1.0)]

    def averaged(model, parts, x, t, words):
        return v3_many.guess_noise(model, [(c, d, s / len(parts)) for c, d, s in parts], x, t, words)

    run["scores"]["outline"] = test.score([both[0]])
    run["scores"]["depth"] = test.score([both[1]])
    run["scores"]["both"] = test.score(both)
    run["scores"]["averaged"] = test.score(both, averaged)

    RUN.parent.mkdir(parents=True, exist_ok=True)
    RUN.write_text(json.dumps(run, separators=(",", ":")) + "\n")
    table(run)
    print("moved in the zeroed copy:", run["moved"])


if __name__ == "__main__":
    main()
