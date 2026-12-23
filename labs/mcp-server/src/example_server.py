"""Starts the example server in one of the four versions.

    python -m src.example_server                          v0: talks through stdin and stdout
    python -m src.example_server --version v3 --port 8080     v1, v2, v3: http://127.0.0.1:8080/mcp

MCP_TOKEN    if set, v1 to v3 want it as "Authorization: Bearer ..."
MCP_SECRET   v3 seals its questions with it. All copies of a server need the same one.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import secrets
import sys
from pathlib import Path

from src import v0_stdio
from src.cluster import Cluster, serve_cluster
from src.server import Server
from src.v1_http import Http as V1
from src.v2_advanced import Http as V2
from src.v3_ask import Http as V3

LOGS = Path(__file__).resolve().parent.parent / "examples" / "logs"


def http(version: str, server: Server) -> V1:
    token = os.environ.get("MCP_TOKEN")
    if version == "v1":
        return V1(server, token=token)
    if version == "v2":
        return V2(server, token=token)
    secret = os.environ.get("MCP_SECRET")
    if secret is None:
        print("no MCP_SECRET: a yes only counts until this server stops", file=sys.stderr)
        secret = secrets.token_hex(32)
    return V3(server, secret.encode(), token=token)


def main() -> None:
    options = argparse.ArgumentParser(description="An MCP server for a small, invented GPU cluster")
    options.add_argument("--version", choices=["v0", "v1", "v2", "v3"], default="v0")
    options.add_argument("--port", type=int, default=8080)
    options.add_argument("--logs", type=Path, default=LOGS, help="the only folder that read_log may read")
    options.add_argument("--pace", type=float, default=1.0, help="seconds for the test of one GPU")
    given = options.parse_args()

    server = serve_cluster(Cluster(lambda gpu: asyncio.sleep(given.pace)), given.logs)
    if given.version == "v0":
        v0_stdio.main(server)
        return
    import uvicorn

    # Only for programs on this computer. Whoever opens it to a network needs MCP_TOKEN and TLS.
    uvicorn.run(http(given.version, server).app, host="127.0.0.1", port=given.port, log_level="warning")


if __name__ == "__main__":
    main()
