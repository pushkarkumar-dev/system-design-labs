"""v2: a model moves out when another one needs its place.

The memory of the GPU is small. When a model does not fit any more, the model that
was not used for the longest time moves to the main memory, which is much bigger. It
does not have to come from the disk again, because the cache of v1 still has it.

Every move copies gigabytes. So only a node that really runs loads its model: v1 looks
in the cache first, and that order matters now. With a new seed, the text encoder can
stay outside.

What is still wrong: two workflows at the same time would push out each other's models
in the middle of the work. The server solves this: one worker takes them one by one.
"""

from __future__ import annotations

from .gpu import Gpu, OutOfMemory
from .nodes import Model
from .v1_cached import CachingExecutor


class SharedGpu(Gpu):
    def use(self, model: Model) -> None:
        if model.mb > self.mb:
            raise OutOfMemory(f"{model.file} ({model.part}) needs {model.mb} MB, the GPU has {self.mb} MB")
        if model in self.models:
            self.models.remove(model)
            self.models.append(model)
            return
        while self.used() + model.mb > self.mb:
            oldest = self.models[0]
            self.move_out(oldest)
        self.move_in(model)


class OffloadingExecutor(CachingExecutor):
    def __init__(self, vram_mb: int = 12_000) -> None:
        super().__init__(vram_mb)
        self.gpu = SharedGpu(vram_mb, self.log)
