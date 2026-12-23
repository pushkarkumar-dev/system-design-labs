import struct

import numpy as np
import pytest

from src import gguf
from src.schemes import bell_curve, run

MATRIX = bell_curve(128 * 64).reshape(64, 128)
BIAS = bell_curve(100, seed=1)


@pytest.fixture
def file(tmp_path):
    path = tmp_path / "small.gguf"
    gguf.write(path, {"matrix": MATRIX, "bias": BIAS}, {"general.architecture": "example"})
    return path


def test_what_goes_in_comes_out(file):
    tensors, settings = gguf.read(file)
    assert settings == {"general.architecture": "example"}
    assert list(tensors) == ["matrix", "bias"]
    np.testing.assert_array_equal(tensors["bias"], BIAS)  # small things stay floats
    np.testing.assert_array_equal(tensors["matrix"].ravel(), run("v3", MATRIX).restored)
    assert tensors["matrix"].shape == (64, 128)


def test_every_byte_has_its_place(file):
    """Reads the file by hand, with nothing from gguf.py."""
    data = file.read_bytes()
    assert struct.unpack_from("<4sIQQ", data, 0) == (b"GGUF", 3, 2, 1)
    place = 24

    def text():
        nonlocal place
        (size,) = struct.unpack_from("<Q", data, place)
        place += 8 + size
        return data[place - size : place].decode()

    def numbers(layout):
        nonlocal place
        found = struct.unpack_from(layout, data, place)
        place += struct.calcsize(layout)
        return found

    assert text() == "general.architecture"
    assert numbers("<I") == (8,)  # a text
    assert text() == "example"

    assert text() == "matrix"
    assert numbers("<IQQ") == (2, 128, 64)  # two dimensions, the length of a row first
    assert numbers("<IQ") == (2, 0)  # Q4_0, at the start
    assert text() == "bias"
    assert numbers("<IQ") == (1, 100)
    kind, start = numbers("<IQ")
    assert kind == 0  # F32
    assert start % 32 == 0
    assert start >= 64 * 128 // 32 * 18

    body = (place + 31) // 32 * 32
    assert len(data) == body + start + 416  # 400 bytes, filled up to a multiple of 32
    np.testing.assert_array_equal(np.frombuffer(data, "<f4", 100, body + start), BIAS)


def test_a_matrix_whose_rows_do_not_fit_into_blocks_stays_as_it_is(tmp_path):
    odd = bell_curve(300).reshape(3, 100)
    gguf.write(tmp_path / "odd.gguf", {"odd": odd}, {})
    np.testing.assert_array_equal(gguf.read(tmp_path / "odd.gguf")[0]["odd"], odd)


def test_a_damaged_file_is_an_error(file, tmp_path):
    data = file.read_bytes()
    for name, damaged in {
        "cut in the list": data[:60],
        "cut in the weights": data[:-500],
        "another format": b"ZIP!" + data[4:],
        "another version": data[:4] + b"\x02" + data[5:],
    }.items():
        path = tmp_path / name
        path.write_bytes(damaged)
        with pytest.raises(ValueError):
            gguf.read(path)
