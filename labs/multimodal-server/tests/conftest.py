import random

import pytest
import torch

from src.model import load_model
from src.pictures import Picture

LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
MENU = ["CATS", "DOGS", "OWLS", "BEES"]


def pytest_configure() -> None:
    torch.set_num_threads(1)     # tiny tables: more threads only wait for each other


@pytest.fixture(scope="session")
def model():
    return load_model()


@pytest.fixture
def menu() -> Picture:
    return Picture.of(MENU, "menu.png")


def boards(how_many: int, seed: int = 5) -> list[list[str]]:
    """Boards made by chance, the same on every run."""
    chance = random.Random(seed)
    return [["".join(chance.choice(LETTERS) for _ in range(4)) for _ in range(4)]
            for _ in range(how_many)]
