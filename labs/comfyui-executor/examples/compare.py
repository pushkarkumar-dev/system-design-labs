"""One change after the other, and what each version does about it.

    python examples/compare.py          a GPU with 12 GB
    python examples/compare.py 8000     with 8 GB
"""

import json
import sys
from pathlib import Path

LAB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAB))

from src import CachingExecutor, Executor, OffloadingExecutor
from src.gpu import OutOfMemory

FIRST = json.loads((LAB / "examples" / "workflow_api.json").read_text())

CHANGES = [
    ("first run", None),
    ("nothing changed", None),
    ("another seed", ("3", "seed", 6)),
    ("another text", ("6", "text", "a dog on a red sofa")),
    ("another file name", ("9", "filename_prefix", "sofa")),
    ("another checkpoint", ("4", "ckpt_name", "anime.safetensors")),
    ("the first one again", None),
]


def changed(change) -> dict:
    workflow = json.loads(json.dumps(FIRST))
    if change:
        node_id, name, value = change
        workflow[node_id]["inputs"][name] = value
    return workflow


def small(pixels) -> list[str]:
    return ["".join(" .:-=+*#%@"[p * 10 // 256] * 2 for p in row[::8]) for row in pixels[::8]]


def main() -> None:
    vram_mb = int(sys.argv[1]) if len(sys.argv) > 1 else 12_000
    versions = {"v0": Executor(vram_mb), "v1": CachingExecutor(vram_mb), "v2": OffloadingExecutor(vram_mb)}
    for title, change in CHANGES:
        print(title)
        for name, executor in versions.items():
            try:
                pixels = executor.run(changed(change))["8"][0]
                ending = ""
            except OutOfMemory as error:
                ending = f"   FAILS: {error}"
            ran = sum(1 for what, _ in executor.log if what == "ran")
            moved = sum(model.mb for what, model in executor.log if what == "in")
            print(f"  {name}  {ran} of 7 nodes run, {moved:5,} MB into the GPU{ending}")
        print("\n".join("        " + line for line in small(pixels)))


if __name__ == "__main__":
    main()
