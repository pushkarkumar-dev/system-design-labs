"""The nodes of ComfyUI's default workflow, as small stand-ins.

A node is a function: inputs in, a tuple of outputs out. The names are those of
ComfyUI, so a workflow from its menu "File -> Export (API)" runs here too.

No real model runs here. A model is only a name and a size, and the sampler makes
a small pattern. But as in the real thing, every setting changes the picture. So
if the executor hands out an old result by mistake, you can see it.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass
from zlib import compress, crc32

# What is in a checkpoint, in MB. These are the sizes of SDXL with two bytes for
# each weight; the file sd_xl_base_1.0.safetensors has 6,938 MB.
PARTS = {"model": 5_135, "clip": 1_635, "vae": 167}


@dataclass(frozen=True)
class Model:
    file: str
    part: str
    mb: int


@dataclass(frozen=True)
class SavedImage:
    filename: str
    pixels: list[list[int]]


def numbers(count: int, *what) -> list[int]:
    """`count` numbers from 0 to 255 that depend on `what`, and on nothing else."""
    x = 1 + crc32("|".join(map(str, what)).encode()) % 2147483646
    out = []
    for _ in range(count):
        x = x * 48271 % 2147483647
        out.append(x % 256)
    return out


def load_checkpoint(ckpt_name):
    """The real one reads the whole file from the disk."""
    return tuple(Model(ckpt_name, part, mb) for part, mb in PARTS.items())


def encode_text(clip, text):
    """The real one runs the text encoder. For SDXL it gives 77 x 2,048 numbers."""
    return (numbers(8, clip.file, text),)


def empty_latent(width, height, batch_size=1):
    """The sampler works on a small version of the picture: 8 times smaller in both directions."""
    if batch_size != 1 or min(width, height) < 8:
        raise ValueError("the stand-in makes one picture at a time, of 8 x 8 pixels or more")
    return ([[0] * (width // 8) for _ in range(height // 8)],)


def sample(model, seed, steps, cfg, sampler_name, scheduler, positive, negative, latent_image, denoise=1):
    """Starts with noise from the seed. Every step goes a fifth of the way to a pattern
    that all the settings decide. The real one runs the big model in every step."""
    width = len(latent_image[0])
    count = len(latent_image) * width
    noise = numbers(count, seed)
    goal = numbers(count, model.file, seed, cfg, sampler_name, scheduler, positive, negative)
    out = []
    for y, line in enumerate(latent_image):
        values = []
        for x, value in enumerate(line):
            value += denoise * noise[y * width + x]
            mirrored = min(x, width - 1 - x)  # left and right the same: easy to tell apart
            for _ in range(steps):
                value += (goal[y * width + mirrored] - value) / 5
            values.append(value)
        out.append(values)
    return (out,)


def decode(samples, vae):
    """Every number becomes a square of 8 x 8 pixels. The VAE has a small say in the brightness."""
    bright = numbers(1, vae.file)[0]
    pixels = []
    for line in samples:
        row = [min(255, int((9 * value + bright) / 10 + 0.5)) for value in line for _ in range(8)]
        pixels += [row] * 8
    return (pixels,)


def save(images, filename_prefix="ComfyUI"):
    """The real one writes a file and counts up the number in its name."""
    number = crc32(bytes(pixel for row in images for pixel in row))
    return (SavedImage(f"{filename_prefix}_{number:08x}.png", images),)


NODES = {
    "CheckpointLoaderSimple": load_checkpoint,
    "CLIPTextEncode": encode_text,
    "EmptyLatentImage": empty_latent,
    "KSampler": sample,
    "VAEDecode": decode,
    "SaveImage": save,
}


def png(pixels: list[list[int]]) -> bytes:
    """A grey picture as a PNG file."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", crc32(kind + data))

    head = struct.pack(">IIBBBBB", len(pixels[0]), len(pixels), 8, 0, 0, 0, 0)
    rows = b"".join(b"\0" + bytes(row) for row in pixels)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", compress(rows)) + chunk(b"IEND", b"")
