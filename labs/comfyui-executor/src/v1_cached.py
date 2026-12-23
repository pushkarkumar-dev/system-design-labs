"""v1: keep every result, and use it again.

When does a node give the same result as before? When it is the same kind of node,
with the same settings, and the nodes before it give the same results as before. So
the key of a result is its recipe: the node, its settings, and the keys of the nodes
before it. A new seed changes the key of the sampler and of everything after it. The
checkpoint and the texts keep their keys, and come from the cache.

ComfyUI does it this way too (CacheKeySetInputSignature in comfy_execution/caching.py).
The other way is to hash the inputs themselves. It would save more: a node whose
inputs turn out to be the same would not run again. But then gigabytes go through the
hash, and only while it runs can you know what has to run.

What is still wrong: the models stay in the memory of the GPU for the next run. With a
second checkpoint it is full, and the run fails. v2 solves that.
"""

from __future__ import annotations

import json
from hashlib import sha256

from .v0_dag import Executor, Workflow, call, in_order, is_link

CACHE_SIZE = 1_000  # results. Without a limit, a server would grow forever.


def recipe(node: dict, keys: dict[str, str]) -> str:
    """`keys` has the recipes of the nodes before this one."""
    inputs = node["inputs"]
    parts = [node["class_type"]]
    for name, value in sorted(inputs.items()):
        if is_link(value):
            source, output = value
            value = [keys[source], output]
        parts.append([name, value])
    text = json.dumps(parts)
    return sha256(text.encode()).hexdigest()


class CachingExecutor(Executor):
    def __init__(self, vram_mb: int = 12_000) -> None:
        super().__init__(vram_mb)
        self.cache: dict[str, tuple] = {}  # recipe -> outputs

    def run(self, workflow: Workflow) -> dict[str, tuple]:
        self.log.clear()
        if len(self.cache) > CACHE_SIZE:
            self.cache.clear()
        keys, results = {}, {}
        for node_id in in_order(workflow):
            node = workflow[node_id]
            key = recipe(node, keys)
            if key in self.cache:
                self.log.append(("cached", node_id))
            else:
                inputs = self.collect(node, results)
                self.load_models(inputs)
                self.cache[key] = call(node, inputs)
                self.log.append(("ran", node_id))
            keys[node_id] = key
            results[node_id] = self.cache[key]
        return results
