"""Local MCP client for a single, verifiable website task."""

import asyncio
import os
import sys
from pathlib import Path

from mcp import Client
from mcp.client.stdio import StdioServerParameters


async def visit(kind, site):
    env = {
        name: os.environ[name]
        for name in (
            "AGENT_INSTALLATION",
            "AGENT_TEST_HOME",
            "AGENT_TEST_DB",
            "AGENT_PILOT_ORIGIN",
            "AGENT_PILOT_ISSUER",
        )
        if name in os.environ
    }
    if (
        env.get("AGENT_TEST_DB") == "1"
        and env.get("AGENT_PILOT_ISSUER") == "https://127.0.0.1:4310"
    ):
        for name in ("SSL_CERT_FILE", "NODE_EXTRA_CA_CERTS", "AGENT_TEST_TLS_PIN"):
            env[name] = os.environ[name]
    target = StdioServerParameters(
        command=sys.executable,
        args=[str(Path(__file__).with_name("server.py")), "--examples"],
        env=env,
    )
    async with Client(target, read_timeout_seconds=35) as client:
        tools = {t.name for t in (await client.list_tools()).tools}
        if tools != {
            "agent_sign_in",
            "agent_sign_out",
            "agent_status",
            "margin_add_book",
            "fieldnotes_save_revision",
            "reference_state",
        }:
            raise RuntimeError("Tool discovery failed")

        async def call(name, **kwargs):
            response = await client.call_tool(name, kwargs)
            if response.is_error or not isinstance(response.structured_content, dict):
                raise RuntimeError("MCP operation failed")
            return response.structured_content

        if await call("agent_status") != {"status": "idle"}:
            raise RuntimeError("Expected a fresh browser")
        if await call("agent_sign_in", site="unsupported") != {"status": "unsupported"}:
            raise RuntimeError("Unknown website must be refused")
        try:
            login = await call("agent_sign_in", site=site)
            if login != {"status": "signed_in"}:
                if login in (
                    {"status": "pending"},
                    {"status": "expired"},
                    {"status": "denied"},
                    {"status": "unavailable"},
                    {"status": "unsupported"},
                    {"status": "browser_unavailable"},
                ):
                    raise RuntimeError("Sign-in " + login["status"])
                raise RuntimeError("Invalid sign-in output")
            if await call("agent_sign_in", site=site) != {"status": "busy"}:
                raise RuntimeError("Active task replaced")
            command = {
                "margin": "margin_add_book",
                "journal": "fieldnotes_save_revision",
            }[kind]
            field = "books" if kind == "margin" else "revisions"
            state = await call("reference_state")
            if state.get("status") != "verified" or type(state.get(field)) is not int:
                raise RuntimeError("Cannot verify initial state")
            result = await call(command)
            if (
                set(result) != {"status", "before", "after"}
                or result["status"] != "verified"
                or type(result["before"]) is not int
                or result["before"] != state[field]
                or result["after"] != result["before"] + 1
                or await call("reference_state")
                != {"status": "verified", field: result["after"]}
            ):
                raise RuntimeError("Unverified website task")
        finally:
            logout = await call("agent_sign_out")
        if logout != {"status": "signed_out"} or await call("agent_status") != {
            "status": "idle"
        }:
            raise RuntimeError("Website logout unconfirmed")
        print(
            f"MCP {client.protocol_version} · {kind} {result['before']} → {result['after']} · signed out"
        )


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in {"margin", "journal"}:
        sys.exit("Use visit.py margin|journal <client-id>")
    asyncio.run(visit(*sys.argv[1:]))
