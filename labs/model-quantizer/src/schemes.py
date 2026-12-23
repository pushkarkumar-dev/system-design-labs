"""The switch: four versions with the same two functions, and what to measure.

    data = quantize(weights)            weights in, the bytes of the file out
    weights = restore(data, count)      and back again, a little different
"""

from dataclasses import dataclass

import numpy as np

from . import v0_int8, v1_int4, v2_groups, v3_blocks

VERSIONS = {"v0": v0_int8, "v1": v1_int4, "v2": v2_groups, "v3": v3_blocks}


@dataclass
class Result:
    restored: np.ndarray
    size: int  # bytes, with the scales
    bits_per_weight: float
    times_smaller: float  # than 32 bit floats
    error: float
    worst: float


def run(version: str, weights) -> Result:
    """Quantizes and restores the weights, and measures what was lost."""
    if version not in VERSIONS:
        raise ValueError(f"no version {version!r}, there is {', '.join(VERSIONS)}")
    weights = np.asarray(weights, np.float32).ravel()
    if weights.size == 0 or not np.isfinite(weights).all():
        raise ValueError("needs at least one weight, and only finite numbers")

    scheme = VERSIONS[version]
    with np.errstate(over="ignore", invalid="ignore"):  # a scale that is too large, see below
        data = scheme.quantize(weights)
        restored = scheme.restore(data, weights.size)
    if not np.isfinite(restored).all():
        raise ValueError(f"{version} cannot store weights this large")
    return Result(
        restored=restored,
        size=len(data),
        bits_per_weight=8 * len(data) / weights.size,
        times_smaller=weights.nbytes / len(data),
        error=error(weights, restored),
        worst=float(np.abs(weights - restored).max()),
    )


def error(weights, restored) -> float:
    """How much was lost, as a share of all there was: |difference| / |weights|.

    0 is perfect, and 1 is what you get when every weight becomes zero.
    """
    whole = float(np.linalg.norm(weights))
    lost = float(np.linalg.norm(weights - restored))
    return lost / whole if whole > 0 else 0.0


def bell_curve(count: int, outlier: float = 0.0, seed: int = 0) -> np.ndarray:
    """Weights as they look in a trained matrix: most are small, both signs.

    With `outlier` one of them is that many times as large as a normal weight.
    """
    weights = np.random.default_rng(seed).normal(0, 1, count).astype(np.float32)
    if outlier:
        weights[count // 2] = outlier
    return weights * np.float32(0.02)
