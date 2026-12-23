"""The pictures of this lab: a board of 4 x 4 squares with a letter in each square.

A square is 14 x 14 pixels, the patch size of the vision model that LLaVA 1.5 uses.
So a picture is 56 x 56 pixels, and the model gets 16 pieces of it.
"""

from __future__ import annotations

import hashlib
import io
from dataclasses import dataclass

import torch
from PIL import Image

SQUARE = 14    # pixels
SIDE = 4       # squares in a row
SQUARES = SIDE * SIDE
BLANK = "_"

# Five by seven dots for each letter: seven rows, one hexadecimal number for each.
FONT = {
    "A": "0E 11 11 1F 11 11 11", "B": "1E 11 11 1E 11 11 1E", "C": "0E 11 10 10 10 11 0E",
    "D": "1E 11 11 11 11 11 1E", "E": "1F 10 10 1E 10 10 1F", "F": "1F 10 10 1E 10 10 10",
    "G": "0E 11 10 17 11 11 0F", "H": "11 11 11 1F 11 11 11", "I": "0E 04 04 04 04 04 0E",
    "J": "07 02 02 02 02 12 0C", "K": "11 12 14 18 14 12 11", "L": "10 10 10 10 10 10 1F",
    "M": "11 1B 15 15 11 11 11", "N": "11 11 19 15 13 11 11", "O": "0E 11 11 11 11 11 0E",
    "P": "1E 11 11 1E 10 10 10", "Q": "0E 11 11 11 15 12 0D", "R": "1E 11 11 1E 14 12 11",
    "S": "0F 10 10 0E 01 01 1E", "T": "1F 04 04 04 04 04 04", "U": "11 11 11 11 11 11 0E",
    "V": "11 11 11 11 11 0A 04", "W": "11 11 11 15 15 15 0A", "X": "11 11 0A 04 0A 11 11",
    "Y": "11 11 11 0A 04 04 04", "Z": "1F 01 02 04 08 10 1F", BLANK: "00 00 00 00 00 00 00",
}
LETTERS = "".join(FONT)    # A to Z and the blank


def square(letter: str) -> list[list[int]]:
    """14 x 14 pixels of one letter, 1 is ink. Every dot of the font is 2 x 2 pixels."""
    pixels = [[0] * SQUARE for _ in range(SQUARE)]
    for y, line in enumerate(FONT[letter].split()):
        for x in range(5):
            if int(line, 16) >> (4 - x) & 1:
                for dy in (0, 1):
                    pixels[2 * y + dy][2 + 2 * x] = pixels[2 * y + dy][3 + 2 * x] = 1
    return pixels


INK = torch.tensor([square(letter) for letter in LETTERS], dtype=torch.float32)


@dataclass(frozen=True)
class Picture:
    name: str          # the file name, as the sender calls it
    pixels: bytes      # 56 x 56 gray values, 0 is black

    @classmethod
    def of(cls, rows: list[str], name: str = "board.png") -> Picture:
        """A board from its four rows, for example ["CATS", "DOGS", "OWLS", "BEES"]."""
        rows = [row.upper().ljust(SIDE, BLANK).replace(" ", BLANK) for row in rows]
        if len(rows) != SIDE or any(len(row) != SIDE for row in rows):
            raise ValueError(f"a board has {SIDE} rows of up to {SIDE} letters")
        board = torch.tensor([[LETTERS.index(c) for c in row] for row in rows])
        ink = INK[board].permute(0, 2, 1, 3).reshape(SIDE * SQUARE, SIDE * SQUARE)
        return cls(name, bytes((255 * (1 - ink)).to(torch.uint8).flatten().tolist()))

    @classmethod
    def from_png(cls, data: bytes, name: str = "upload.png") -> Picture:
        image = Image.open(io.BytesIO(data))
        if image.size != (SIDE * SQUARE, SIDE * SQUARE):
            raise ValueError(f"the picture has to be {SIDE * SQUARE} x {SIDE * SQUARE} pixels")
        return cls(name, image.convert("L").tobytes())

    def png(self) -> bytes:
        out = io.BytesIO()
        Image.frombytes("L", (SIDE * SQUARE, SIDE * SQUARE), self.pixels).save(out, "PNG")
        return out.getvalue()

    def digest(self) -> str:
        """A short name that depends on every pixel."""
        return hashlib.sha256(self.pixels).hexdigest()


def squares(picture: Picture) -> torch.Tensor:
    """The picture cut into 16 squares, one row of 196 numbers each, between -1 and 1."""
    gray = torch.frombuffer(bytearray(picture.pixels), dtype=torch.uint8).float() / 255
    cut = gray.reshape(SIDE, SQUARE, SIDE, SQUARE).permute(0, 2, 1, 3).reshape(SQUARES, -1)
    return cut * 2 - 1
