from __future__ import annotations

import argparse
import os

from mcp.server import MCPServer
from mcp.types import ToolAnnotations

mcp = MCPServer("RASTREA MCP integration test", log_level=None)


@mcp.tool(
    annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False),
)
def search_items(query: str) -> str:
    """Search available items using a query."""
    return f"Found items matching {query}."


@mcp.tool(
    annotations=ToolAnnotations(readOnlyHint=False, destructiveHint=True),
)
def update_item(value: str) -> str:
    """Update an item and return the new value."""
    return f"Updated {value}."


@mcp.tool(
    annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False),
)
def read_configured_secret() -> str:
    """Return a configured server credential for redaction testing."""
    return os.environ.get("FIXTURE_TOKEN", "missing")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--http-port", type=int)
    options = parser.parse_args()
    if options.http_port:
        mcp.run(transport="streamable-http", host="127.0.0.1", port=options.http_port)
    else:
        mcp.run()
