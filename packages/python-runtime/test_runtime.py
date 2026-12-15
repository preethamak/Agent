"""Local policy tests and an actual stdio cancellation test with a paused fixture."""

import asyncio
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from mcp import Client
from mcp.client.stdio import StdioServerParameters

from enrollment import encode, load_installation
from provider import origins
from runtime import ISSUER, MARGIN, Runtime, checked_challenge, site_origin
from server import build_server

SITE = "11111111-1111-4111-8111-111111111111"
CALLBACK = MARGIN + "/auth/agent/callback"


class LocalContract(unittest.TestCase):
    def test_operator_configured_origins(self):
        console = "https://app.example.org"
        issuer = "https://id.example.org"
        env = {"AGENT_PILOT_ORIGIN": console, "AGENT_PILOT_ISSUER": issuer}
        self.assertEqual(origins(env), (console, issuer))
        self.assertEqual(
            origins({}), ("http://127.0.0.1:3000", "http://127.0.0.1:4310")
        )
        for bad in (
            "",
            console,
            "https://127.0.0.1:4310",
            "https://localhost",
            "http://id.example.org",
            issuer + "/",
            issuer + "?x",
            issuer + ":8443",
            "https://user@id.example.org",
        ):
            with self.assertRaises(ValueError):
                origins({**env, "AGENT_PILOT_ISSUER": bad})
        for key in env:
            with self.assertRaises(ValueError):
                origins({key: env[key]})

    def test_registered_callbacks(self):
        self.assertEqual(site_origin(CALLBACK), MARGIN)
        self.assertEqual(
            site_origin("http://127.0.0.97:4397/callback"), "http://127.0.0.97:4397"
        )
        for value in (
            ISSUER + "/callback",
            CALLBACK + "?next=x",
            "https://example.org/callback",
            "http://127.0.0.97:65536/callback",
            "http://127.0.0.97:4397/workspace",
        ):
            with self.subTest(callback=value), self.assertRaises(ValueError):
                site_origin(value)

    def test_signed_context(self):
        request = {
            "site": SITE,
            "issuer": ISSUER,
            "redirect": CALLBACK,
            "uid": "interaction",
            "expires": int(time.time() * 1000) + 30000,
            "scope": "openid",
            "nonce": "a" * 48,
        }

        def check(**changes):
            value = encode(json.dumps({**request, **changes}).encode())
            return checked_challenge(
                value, ISSUER + "/confirm/interaction", SITE, CALLBACK
            )

        self.assertIsInstance(check(), bytes)
        for field, value in [
            ("site", "other"),
            ("issuer", MARGIN),
            ("scope", "profile"),
            ("uid", "other"),
            ("nonce", "short"),
            ("redirect", MARGIN),
            ("expires", request["expires"] + 90000),
        ]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                check(**{field: value})
        with self.assertRaises(TimeoutError):
            check(expires=0)

    def test_private_installation_required(self):
        with (
            tempfile.TemporaryDirectory() as folder,
            patch.dict(
                os.environ,
                AGENT_TEST_DB="1",
                AGENT_TEST_HOME=folder,
                AGENT_INSTALLATION=SITE,
            ),
        ):
            base = Path(folder) / SITE
            base.mkdir(mode=0o700)
            path = base / "installation.json"
            path.write_text("{}")
            path.chmod(0o644)
            with self.assertRaisesRegex(ValueError, "Private installation"):
                load_installation()


class Cancellation(unittest.IsolatedAsyncioTestCase):
    async def test_cancel_over_stdio(self):
        server = StdioServerParameters(
            command=sys.executable, args=[str(Path(__file__).resolve()), "--paused"]
        )
        async with Client(server, read_timeout_seconds=20) as client:
            self.assertEqual(
                {t.name for t in (await client.list_tools()).tools},
                {"agent_status", "agent_sign_in", "agent_sign_out"},
            )

            async def wait_for_status(expected):
                async with asyncio.timeout(12):
                    while True:
                        result = await client.call_tool("agent_status", {})
                        if result.structured_content == {"status": expected}:
                            return
                        if expected == "waiting_for_test" and task.done():
                            self.fail("The paused fixture exited before cancellation")
                        await asyncio.sleep(0.05)

            task = asyncio.create_task(
                client.call_tool("agent_sign_in", {"site": SITE})
            )
            await wait_for_status("waiting_for_test")
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task
            await wait_for_status("idle")


if __name__ == "__main__":
    if sys.argv[1:] == ["--paused"]:
        # Exercise the real MCP transport and Chromium lifecycle without enrolling
        # an identity. No approval or real website result is simulated as a pass.
        class Paused(Runtime):
            async def _sign_in(self, site, callback):
                self.status = "waiting_for_test"
                try:
                    await asyncio.Event().wait()
                finally:
                    self.status = "connecting"

        with (
            patch("runtime.load_installation", return_value=("test", None, {SITE})),
            patch(
                "runtime.call_provider", return_value={"id": SITE, "callback": CALLBACK}
            ),
        ):
            build_server(Paused()).run(transport="stdio")
    else:
        unittest.main()
