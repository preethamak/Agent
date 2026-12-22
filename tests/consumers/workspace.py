"""Exercise the real website connector over stdio in a disposable test home."""

import asyncio
import json
import os
import sys
from pathlib import Path

from mcp import Client
from mcp.client.stdio import StdioServerParameters


async def check():
    if os.environ.get("AGENT_TEST_DB") != "1":
        raise RuntimeError("Test configuration required")
    target = StdioServerParameters(
        command=sys.executable,
        args=[str(Path.cwd() / "server.py"), "--workspace"],
        env={
            name: os.environ[name]
            for name in (
                "AGENT_INSTALLATION",
                "AGENT_TEST_DB",
                "AGENT_TEST_HOME",
                "PLAYWRIGHT_BROWSERS_PATH",
            )
            if name in os.environ
        },
    )
    async with Client(target, read_timeout_seconds=35) as client:
        allowed = {tool.name for tool in (await client.list_tools()).tools}
        if allowed != {
            "agent_status",
            "agent_sign_in",
            "agent_sign_out",
            "workspace_layout",
            "workspace_set_layout",
        }:
            raise RuntimeError("Unexpected workspace tools")
        for line in sys.stdin:
            name, arguments = json.loads(line)
            if name not in allowed:
                raise RuntimeError("Unknown tool")
            result = await client.call_tool(name, arguments)
            if result.is_error or not isinstance(result.structured_content, dict):
                raise RuntimeError("MCP operation failed")
            print(json.dumps(result.structured_content), flush=True)


asyncio.run(check())
