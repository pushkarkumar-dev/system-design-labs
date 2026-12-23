"""The memory of a GPU. It only counts megabytes, so no GPU is needed."""

from __future__ import annotations

from .nodes import Model


class OutOfMemory(RuntimeError):
    pass


class Gpu:
    """A model that was moved in stays in."""

    def __init__(self, mb: int, log: list) -> None:
        self.mb = mb
        self.log = log
        self.models: list[Model] = []  # the one that was used last is at the end

    def used(self) -> int:
        return sum(model.mb for model in self.models)

    def use(self, model: Model) -> None:
        if model not in self.models:
            self.move_in(model)

    def move_in(self, model: Model) -> None:
        free = self.mb - self.used()
        if model.mb > free:
            raise OutOfMemory(f"{model.file} ({model.part}) needs {model.mb} MB, {free} MB are free")
        self.models.append(model)
        self.log.append(("in", model))

    def move_out(self, model: Model) -> None:
        self.models.remove(model)
        self.log.append(("out", model))
