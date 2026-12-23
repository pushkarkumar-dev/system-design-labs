"""The picture on the lab's page has its own small copy of the executors, in JavaScript.
It writes down what it did with many orders (page_cases.json). The Python code has to do
the same: the same nodes in the same order, the same models in and out, the same keys and
the same pictures."""

import copy
import json
from hashlib import sha256
from pathlib import Path

import pytest

from src.gpu import OutOfMemory
from src.nodes import numbers
from src.v0_dag import Executor, in_order
from src.v1_cached import CachingExecutor, recipe
from src.v2_offload import OffloadingExecutor

CASES = json.loads((Path(__file__).parent / "page_cases.json").read_text(encoding="utf-8"))
WORKFLOW = json.loads((Path(__file__).parents[1] / "examples" / "workflow_api.json").read_text(encoding="utf-8"))
VERSIONS = [Executor, CachingExecutor, OffloadingExecutor]
WHERE = {"seed": ("3", "seed"), "text": ("6", "text"), "avoid": ("7", "text"), "file": ("4", "ckpt_name"), "name": ("9", "filename_prefix")}


def order(changes):
    workflow = copy.deepcopy(CASES["workflow"])
    for name, value in changes.items():
        node_id, setting = WHERE[name]
        workflow[node_id]["inputs"][setting] = value + ".safetensors" if name == "file" else value
    return workflow


def name(thing):
    return thing if isinstance(thing, str) else f"{thing.file.removesuffix('.safetensors')}.safetensors:{thing.part}"


def test_the_workflow_is_the_example():
    def plain(workflow):
        return {node_id: (node["class_type"], node["inputs"]) for node_id, node in workflow.items()}

    assert plain(CASES["workflow"]) == plain(WORKFLOW)


def test_the_same_numbers_and_the_same_sha256():
    for what, wanted in CASES["numbers"]:
        assert numbers(*what) == wanted
    for text, wanted in CASES["sha256"]:
        assert sha256(text.encode()).hexdigest() == wanted


@pytest.mark.parametrize("case", CASES["runs"], ids=lambda c: f"v{c['version']}-{c['mb']}")
def test_the_same_log_keys_and_pictures(case):
    executor = VERSIONS[case["version"]](case["mb"])
    pictures = 0
    for step in case["orders"]:
        workflow = order(step["order"])
        try:
            image = executor.run(workflow)["9"][0]
        except OutOfMemory:
            image = None
        # the page also notes the model that did not fit
        assert [[what, name(thing)] for what, thing in executor.log] == [e for e in step["log"] if e[0] != "full"]
        assert [name(model) for model in executor.gpu.models] == step["models"]
        assert (image is None) == (step["picture"] is None) == (step["log"][-1][0] == "full")
        if image:
            pictures += 1
            assert [row[::8] for row in image.pixels[::8]] == step["picture"]
        if case["version"]:
            keys = {}
            for node_id in in_order(workflow):
                keys[node_id] = recipe(workflow[node_id], keys)
            assert step["keys"].items() <= keys.items()
    assert pictures > 0 or case["mb"] < 5_135 or case["version"] < 2
