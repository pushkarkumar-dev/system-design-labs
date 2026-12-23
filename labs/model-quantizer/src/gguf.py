"""Writes and reads GGUF, the file format of llama.cpp (version 3 of the format).

    "GGUF", 3, number of tensors, number of settings
    the settings       key, type, value
    the tensor list    name, shape, type, where its bytes start
    the bytes of the tensors, each one at a multiple of 32

Two tensor types are enough here: Q4_0 (the blocks of v3) for matrices and F32
for everything small, like bias and norm vectors.

The layout is the real one. But llama.cpp needs more settings and a tokenizer
before it can run a model, and this lab does not write those.
"""

import math
import struct
from pathlib import Path

import numpy as np

from . import v3_blocks

F32, Q4_0 = 0, 2  # the numbers of these types in ggml
TEXT = 8  # the number of a text setting
ALIGN = 32


def write(path, tensors: dict, settings: dict) -> None:
    """tensors: name -> numpy array. settings: name -> text."""
    head = b"GGUF" + struct.pack("<IQQ", 3, len(tensors), len(settings))
    for key, value in settings.items():
        head += _text(key) + struct.pack("<I", TEXT) + _text(value)

    body = b""
    for name, weights in tensors.items():
        kind = kind_of(weights)
        shape = weights.shape[::-1]  # GGUF writes the length of a row first
        head += _text(name) + struct.pack(f"<I{len(shape)}Q", len(shape), *shape)
        head += struct.pack("<IQ", kind, len(body))
        body += _fill_up(_to_bytes(weights, kind))
    Path(path).write_bytes(_fill_up(head) + body)


def read(path) -> tuple[dict, dict]:
    """Returns the tensors (as floats again) and the settings."""
    data = Path(path).read_bytes()
    file = _Reader(data)
    if file.take(4) != b"GGUF":
        raise ValueError("this is not a GGUF file")
    version, tensor_count, setting_count = file.numbers("<IQQ")
    if version != 3:
        raise ValueError(f"GGUF version {version}, this reader knows only 3")

    settings = {}
    for _ in range(setting_count):
        key = file.text()
        (kind,) = file.numbers("<I")
        if kind != TEXT:
            raise ValueError(f"setting {key!r} is not a text")
        settings[key] = file.text()

    listed = []
    for _ in range(tensor_count):
        name = file.text()
        (dimensions,) = file.numbers("<I")
        shape = file.numbers(f"<{dimensions}Q")[::-1]
        kind, start = file.numbers("<IQ")
        listed.append((name, shape, kind, start))

    body = len(_fill_up(data[: file.place]))
    tensors = {}
    for name, shape, kind, start in listed:
        count = math.prod(shape)
        size = _size(count, kind)
        piece = data[body + start : body + start + size]
        if len(piece) < size:
            raise ValueError(f"the file ends in the middle of {name!r}")
        tensors[name] = _from_bytes(piece, count, kind).reshape(shape)
    return tensors, settings


def kind_of(weights) -> int:
    """A block must not hold weights of two rows, so the rows have to fit."""
    fits = weights.ndim >= 2 and weights.shape[-1] % 32 == 0
    return Q4_0 if fits else F32


def _to_bytes(weights, kind) -> bytes:
    flat = weights.astype("<f4").ravel()
    return v3_blocks.quantize(flat) if kind == Q4_0 else flat.tobytes()


def _from_bytes(data, count, kind):
    if kind == Q4_0:
        return v3_blocks.restore(data, count)
    return np.frombuffer(data, "<f4")


def _size(count, kind) -> int:
    if kind == Q4_0:
        return count // 32 * v3_blocks.BLOCK.itemsize
    if kind == F32:
        return 4 * count
    raise ValueError(f"tensor type {kind}, this reader knows only F32 and Q4_0")


def _text(value: str) -> bytes:
    data = value.encode()
    return struct.pack("<Q", len(data)) + data


def _fill_up(data: bytes) -> bytes:
    return data + bytes(-len(data) % ALIGN)


class _Reader:
    def __init__(self, data):
        self.data = data
        self.place = 0

    def take(self, size) -> bytes:
        piece = self.data[self.place : self.place + size]
        if len(piece) < size:
            raise ValueError("the file ends too early")
        self.place += size
        return piece

    def numbers(self, layout) -> tuple:
        return struct.unpack(layout, self.take(struct.calcsize(layout)))

    def text(self) -> str:
        (size,) = self.numbers("<Q")
        return self.take(size).decode()
