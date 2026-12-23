import pytest
import torch

from src.diffusion import draw, pure_noise
from src.training import DRAWINGS, base_model, trained_control
from src.world import scenes

torch.set_num_threads(2)


@pytest.fixture(scope="session")
def base():
    return base_model()


@pytest.fixture(scope="session")
def controls(base):
    return {kind: trained_control(base, kind) for kind in DRAWINGS}


@pytest.fixture(scope="session")
def rooms():
    """24 scenes that no training has seen. Their drawings are the task."""
    return scenes(24, torch.Generator().manual_seed(99))


@pytest.fixture(scope="session")
def make(rooms):
    """Draws 24 pictures, always from the same noise."""
    def make(guess_noise):
        return draw(guess_noise, pure_noise(24, seed=7))
    return make
