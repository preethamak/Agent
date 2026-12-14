"""Stdio only. The caller starts a dedicated process for one installation."""

import sys
from contextlib import asynccontextmanager

from mcp.server import MCPServer

from runtime import Runtime


def build_server(runtime, examples=False):
    @asynccontextmanager
    async def lifespan(_):
        try:
            yield {}
        finally:
            await runtime.close()

    app = MCPServer(
        "Continue with Agent", version="0.1.0", lifespan=lifespan, log_level="WARNING"
    )

    @app.tool()
    async def agent_status() -> dict[str, str]:
        """Return the state of this process's local browser task."""
        return {"status": runtime.status}

    @app.tool()
    async def agent_sign_in(site: str) -> dict[str, str]:
        """Start a local browser for an approved registered website client ID."""
        return {"status": await runtime.sign_in(site)}

    @app.tool()
    async def agent_sign_out() -> dict[str, str]:
        """Try website logout and release our isolated context. Closed means local cleanup only."""
        return {"status": await runtime.sign_out()}

    if examples:
        from reference_apps import mount

        mount(app, runtime)
    return app


if __name__ == "__main__":
    try:
        installation = Runtime()
    except (KeyError, ValueError, TypeError, OSError):
        sys.exit(
            "Select a valid private Python installation before starting the server."
        )
    build_server(installation, sys.argv[1:] == ["--examples"]).run(transport="stdio")
