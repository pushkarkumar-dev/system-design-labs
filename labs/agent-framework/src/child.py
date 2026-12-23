"""The other side of v2: one call of a tool, in a process of its own.

Reads the job from stdin and writes the result to stdout, both as JSON.
"""

import importlib
import json
import sys

job = json.load(sys.stdin)
sys.path[:] = job["path"]

# stdout belongs to the result. What a tool prints goes to stderr.
wire, sys.stdout = sys.stdout, sys.stderr

try:
    tool = getattr(importlib.import_module(job["module"]), job["function"])
    answer = {"result": tool(**job["arguments"])}
except Exception as error:
    answer = {"error": str(error)}
json.dump(answer, wire)
