"""v0: run the nodes in the right order.

A workflow is a graph. Every node is a function, and a wire brings an output of
one node to an input of another one: "model": ["4", 0] is the first output of node
"4". So a node has to wait until all the nodes before it are done.

What is still wrong: nothing is kept. Change only the seed, and all seven nodes run
again. The same 6.9 GB come from the disk, and the same text goes through the text
encoder. v1 solves that.
"""

from __future__ import annotations

from collections import defaultdict
from inspect import signature

from .gpu import Gpu
from .nodes import NODES, Model

Workflow = dict[str, dict]


def is_link(value) -> bool:
    """["4", 0]: a wire from the first output of node "4". All other values are settings."""
    return isinstance(value, list) and [type(v) for v in value] == [str, int]


def sources(node: dict) -> set[str]:
    """The nodes that this node waits for."""
    return {v[0] for v in node["inputs"].values() if is_link(v)}


def in_order(workflow: Workflow) -> list[str]:
    """Kahn's algorithm. A node is ready when nothing is missing any more."""
    missing, after = {}, defaultdict(list)
    for node_id, node in workflow.items():
        missing[node_id] = len(sources(node))
        for source in sources(node):
            after[source].append(node_id)
    ready = [n for n in missing if missing[n] == 0]
    for node_id in ready:  # the list grows on the way
        for waiting in after[node_id]:
            missing[waiting] -= 1
            if missing[waiting] == 0:
                ready.append(waiting)
    if len(ready) < len(workflow):
        stuck = [n for n in missing if missing[n] > 0]
        raise ValueError(f"nodes {stuck} never get all their inputs")
    return ready


class Executor:
    def __init__(self, vram_mb: int = 12_000) -> None:
        self.log: list[tuple] = []  # what happened in the last run, in this order
        self.gpu = Gpu(vram_mb, self.log)

    def run(self, workflow: Workflow) -> dict[str, tuple]:
        """The outputs of every node."""
        self.log.clear()
        self.gpu.models.clear()
        results = {}
        for node_id in in_order(workflow):
            node = workflow[node_id]
            inputs = self.collect(node, results)
            self.load_models(inputs)
            results[node_id] = call(node, inputs)
            self.log.append(("ran", node_id))
        return results

    def collect(self, node: dict, results: dict[str, tuple]) -> dict:
        """The settings as they are, and what the wires bring."""
        inputs = {}
        for name, value in node["inputs"].items():
            if is_link(value):
                source, output = value
                value = results[source][output]
            inputs[name] = value
        return inputs

    def load_models(self, inputs: dict) -> None:
        """A node can only use a model that is in the memory of the GPU."""
        for value in inputs.values():
            if isinstance(value, Model):
                self.gpu.use(value)


def call(node: dict, inputs: dict) -> tuple:
    return NODES[node["class_type"]](**inputs)


def check(workflow: Workflow) -> None:
    """Find out what is wrong with a workflow before anything runs."""
    for node_id, node in workflow.items():
        kind = node["class_type"]
        if kind not in NODES:
            raise ValueError(f"node {node_id}: there is no {kind}")
        try:
            signature(NODES[kind]).bind(**node["inputs"])
        except TypeError as error:
            raise ValueError(f"node {node_id} ({kind}): {error}") from None
    in_order(workflow)
