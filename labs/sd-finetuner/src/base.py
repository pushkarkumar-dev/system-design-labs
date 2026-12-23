"""The model that everybody starts from. It comes with the lab, in base.json.

make_base.py trained it. It knows six breeds of dogs, six breeds of cats, and
the words for them. Real base models have learned from billions of pictures.
"""

from __future__ import annotations

import base64
import json
from pathlib import Path

import torch

from .diffusion import Denoiser

FILE = Path(__file__).parent.parent / "base.json"


def base_model() -> Denoiser:
    model = Denoiser()
    model.load_state_dict(unpack(json.loads(FILE.read_text())))
    return model


def pack(model: Denoiser) -> dict[str, dict]:
    """Two bytes for each number. Real models are stored like that too (fp16)."""
    return {
        name: {
            "shape": list(weight.shape),
            "numbers": base64.b64encode(weight.detach().half().numpy().tobytes()).decode(),
        }
        for name, weight in model.state_dict().items()
    }


def unpack(file: dict[str, dict]) -> dict[str, torch.Tensor]:
    return {
        name: torch.frombuffer(bytearray(base64.b64decode(part["numbers"])), dtype=torch.float16)
        .reshape(part["shape"]).float()
        for name, part in file.items()
    }
