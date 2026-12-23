"""The training: take a picture, mix it with noise, and ask which noise it was.

The base model learns it from pictures and words alone. A control learns it
later, with the drawing beside each picture, while the base stays frozen. The
drawings cost nothing: they are made from the pictures.
"""

from __future__ import annotations

import base64
import copy
import json
from collections.abc import Callable
from pathlib import Path

import torch
import torch.nn.functional as F

from . import v0_base, v1_copy
from .diffusion import add_noise
from .model import TIMES, UNet
from .v2_zero import ZeroControl
from .world import SIZE, Scenes, depth, outline

WEIGHTS = Path(__file__).parent.parent / "weights"


def train(
    model,
    guess_noise: Callable,
    scenes: Scenes,
    steps: int,
    lr: float = 2e-3,
    batch: int = 32,
    seed: int = 0,
    on_step: Callable[[int, float], None] | None = None,
    warmup: int = 0,
    average: bool = False,
) -> list[float]:
    """Moves the weights of `model`. guess_noise(x, time, word, which) uses it, `which` are the scenes."""
    learns = [weight for weight in model.parameters() if weight.requires_grad]
    device = learns[0].device
    optimizer = torch.optim.Adam(learns, lr=lr)
    dice = torch.Generator().manual_seed(seed)
    smooth = copy.deepcopy(model).requires_grad_(False) if average else None
    losses = []
    for step in range(steps):
        which = torch.randint(0, len(scenes.words), (batch,), generator=dice)
        time = torch.randint(0, TIMES, (batch,), generator=dice)
        noise = torch.randn(batch, 3, SIZE, SIZE, generator=dice)
        x = add_noise(scenes.pictures[which], noise, time)
        guess = guess_noise(x.to(device), time.to(device), scenes.words[which].to(device), which)
        loss = F.mse_loss(guess, noise.to(device))

        for group in optimizer.param_groups:
            group["lr"] = lr * (1 - step / steps) * min(1, (step + 1) / max(warmup, 1))   # up fast, down slowly
        optimizer.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(learns, 1.0)
        optimizer.step()
        losses.append(loss.item())
        if average:     # a slowly moving mean of the weights draws better pictures than the last ones
            keep = min(0.998, (step + 1) / (step + 100))
            with torch.no_grad():
                torch._foreach_lerp_(list(smooth.parameters()), list(model.parameters()), 1 - keep)
        if on_step:
            on_step(step + 1, losses[-1])
    if average:
        model.load_state_dict(smooth.state_dict())
    return losses


def train_base(base: UNet, scenes: Scenes, **how) -> list[float]:
    def guess_noise(x, time, word, which):
        return v0_base.guess_noise(base, x, time, word)

    return train(base, guess_noise, scenes, **how)


def train_control(base: UNet, control, drawings: torch.Tensor, scenes: Scenes, **how) -> list[float]:
    base.requires_grad_(False)

    def guess_noise(x, time, word, which):
        return v1_copy.guess_noise(base, control, drawings[which].to(x.device), x, time, word)

    return train(control, guess_noise, scenes, **how)


# -- the weights that come with the lab --------------------------------------
# Eight bits for each weight, and one step size for each layer. So the files are
# small, and the page of this lab can load the same ones.

def pack(model) -> dict[str, dict]:
    file = {}
    for name, weight in model.state_dict().items():
        weight = weight.detach().cpu()
        step = max(weight.abs().max().item() / 127, 1e-9)
        whole = (weight / step).round().to(torch.int8)
        file[name] = {
            "shape": list(weight.shape),
            "step": step,
            "numbers": base64.b64encode(whole.numpy().tobytes()).decode(),
        }
    return file


def unpack(file: dict[str, dict]) -> dict[str, torch.Tensor]:
    weights = {}
    for name, part in file.items():
        whole = torch.frombuffer(bytearray(base64.b64decode(part["numbers"])), dtype=torch.int8)
        weights[name] = whole.float().reshape(part["shape"]) * part["step"]
    return weights


def save(model, name: str) -> None:
    WEIGHTS.mkdir(exist_ok=True)
    (WEIGHTS / f"{name}.json").write_text(json.dumps(pack(model)) + "\n")


def load(model, name: str):
    model.load_state_dict(unpack(json.loads((WEIGHTS / f"{name}.json").read_text())))
    return model


def base_model() -> UNet:
    return load(UNet(), "base").requires_grad_(False)


def trained_control(base: UNet, kind: str) -> ZeroControl:
    return load(ZeroControl(base), kind).requires_grad_(False)


DRAWINGS = {
    "outline": lambda scenes: outline(scenes.pictures),
    "depth": lambda scenes: depth(scenes.floors),
}
