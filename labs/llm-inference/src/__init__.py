"""An LLM inference engine in four versions. Start with engine.py, then v0 to v3."""

from __future__ import annotations

import time

from . import v0_naive, v1_kv_cache, v2_static_batch, v3_continuous


def build(version: int, model, seats: int = 4, block: int = v3_continuous.BLOCK, clock=time.perf_counter):
    """The engine of one version. v0 and v1 have one seat, and only v3 has blocks."""
    if version == 0:
        return v0_naive.Engine(model, clock)
    if version == 1:
        return v1_kv_cache.Engine(model, clock)
    if version == 2:
        return v2_static_batch.Engine(model, seats, clock)
    if version == 3:
        return v3_continuous.Engine(model, seats, block, clock)
    raise ValueError(f"there is no version {version}")
