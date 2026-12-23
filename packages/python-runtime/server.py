"""Stdio only. The caller starts a dedicated process for one installation."""

import os
import sys
from contextlib import asynccontextmanager

from mcp.server import MCPServer

from provider import CONSOLE, ISSUER
from runtime import Runtime


def build_server(runtime, examples=False, workspace=False):
    @asynccontextmanager
    async def lifespan(_):
        try:
            yield {}
        finally:
            await runtime.close()

    app = MCPServer(
        "Continue with Agent", version="0.2.0", lifespan=lifespan, log_level="WARNING"
    )

    def outcome(status, site):
        if status == "pending" and runtime.review_code and runtime.target == site:
            return {"status": status, "reviewCode": runtime.review_code}
        if status == "approval_required":
            return {"status": status, "review": CONSOLE + "/console?visit=" + site}
        return {"status": status}

    @app.tool()
    async def agent_status(site: str | None = None) -> dict[str, str]:
        """Get task state. Supply an exact bare hostname or approved client ID to check support and selected identity before opening a browser. Ready means local scope only."""
        if site is None:
            return {"status": runtime.status}
        result = outcome(await runtime.discover(site), site)
        if result["status"] == "ready":
            result["identity"] = "selected"
        return result

    @app.tool()
    async def agent_sign_in(site: str) -> dict[str, str]:
        """Sign in using the selected identity. Stop for owner review on approval_required. Never send credentials or URLs."""
        return outcome(await runtime.sign_in(site), site)

    @app.tool()
    async def agent_sign_out() -> dict[str, str]:
        """Try website logout and release our isolated context. Closed means local cleanup only."""
        return {"status": await runtime.sign_out()}

    if examples:
        from reference_apps import mount

        mount(app, runtime)
    if workspace:
        from workspace import mount_workspace

        mount_workspace(app, runtime)
    return app


if __name__ == "__main__":
    try:
        if sys.argv[1:] not in ([], ["--workspace"], ["--examples"]):
            sys.exit("Unsupported connector mode.")
        # A new pilot user can check an exact registry listing before pairing.
        # Never silently replace an invalid or inaccessible selected installation.
        installation = Runtime(
            discovery_only=ISSUER.startswith("https://")
            and "AGENT_INSTALLATION" not in os.environ
        )
    except (KeyError, ValueError, TypeError, OSError):
        sys.exit(
            "Select a valid private Python installation before starting the server."
        )
    build_server(
        installation, sys.argv[1:] == ["--examples"], sys.argv[1:] == ["--workspace"]
    ).run(transport="stdio")
