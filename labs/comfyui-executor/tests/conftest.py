import json
from pathlib import Path

import pytest

FIRST = (Path(__file__).parent.parent / "examples" / "workflow_api.json").read_text()


def workflow(**changes) -> dict:
    """The example workflow. workflow(seed=6) changes that setting where it exists."""
    nodes = json.loads(FIRST)
    if "text" in changes:
        nodes["6"]["inputs"]["text"] = changes.pop("text")
    if "negative_text" in changes:
        nodes["7"]["inputs"]["text"] = changes.pop("negative_text")
    for name, value in changes.items():
        places = [node["inputs"] for node in nodes.values() if name in node["inputs"]]
        assert places, f"no node has the setting {name}"
        for inputs in places:
            inputs[name] = value
    return nodes


@pytest.fixture
def a_node(monkeypatch):
    """Adds a kind of node for one test."""
    from src.nodes import NODES

    return lambda name, function: monkeypatch.setitem(NODES, name, function)
