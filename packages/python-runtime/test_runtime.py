"""Local policy tests and an actual stdio cancellation test with a paused fixture."""

import asyncio
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from mcp import Client
from mcp.client.stdio import StdioServerParameters
from playwright.async_api import TimeoutError as BrowserTimeout

from enrollment import encode, load_installation
from provider import origins
from reference_apps import mount, reference_kind
from runtime import (
    ISSUER,
    MARGIN,
    Runtime,
    active_landing,
    checked_challenge,
    site_origin,
)
from server import build_server

SITE = "11111111-1111-4111-8111-111111111111"
CALLBACK = MARGIN + "/auth/agent/callback"


class PartnerLanding(unittest.IsolatedAsyncioTestCase):
    async def test_partner_account_and_redirects(self):
        origin = "https://partner.example.org"
        marker = AsyncMock()
        page = SimpleNamespace(
            url=origin + "/account", locator=Mock(return_value=marker)
        )
        self.assertTrue(await active_landing(page, origin))
        page.locator.assert_called_with('[data-agent-session="active"]')
        for url in (
            origin + ".other.org/account",
            origin + ":444/account",
            "http://partner.example.org/account",
        ):
            page.url = url
            self.assertFalse(await active_landing(page, origin))
        page.url = origin + "/account"
        marker.wait_for.side_effect = BrowserTimeout("missing")
        self.assertFalse(await active_landing(page, origin))

        async def navigate(**kwargs):
            page.url = "https://elsewhere.example.org/"

        marker.wait_for.side_effect = navigate
        self.assertFalse(await active_landing(page, origin))

    async def test_account_entry_and_origin_check(self):
        runtime = Runtime(discovery_only=True)
        runtime.origin = "https://partner.example.org"
        page = runtime.page = Mock()
        link = AsyncMock()
        page.get_by_role.return_value = link

        async def navigate(url):
            page.url = url

        page.goto = AsyncMock(side_effect=navigate)
        link.count.side_effect = [0, 1, 1]
        link.get_attribute.return_value = "/auth/agent/start"
        self.assertIs(await runtime._entry(), link)
        self.assertEqual(page.url, runtime.origin + "/account")
        page.goto = AsyncMock()
        page.url = "https://elsewhere.example.org/"
        self.assertIsNone(await runtime._entry())
        link.click.assert_not_called()

    async def test_partner_account_logout(self):
        runtime = Runtime(discovery_only=True)
        runtime.status = "signed_in"
        runtime.context = AsyncMock()
        runtime.origin = "https://partner.example.org"
        page = runtime.page = Mock()
        page.url = runtime.origin + "/account"
        page.locator.return_value = AsyncMock()
        control = AsyncMock()
        page.get_by_role.return_value = control

        async def logout():
            page.url = runtime.origin + "/"

        control.click.side_effect = logout
        control.is_visible.return_value = True
        self.assertEqual(await runtime.sign_out(), "signed_out")
        self.assertEqual(runtime.status, "idle")

    async def test_verifier_requires_server_logout(self):
        for before, after, expected in (
            (200, 403, "signed_out"),
            (200, 200, "check_logout"),
            (403, 403, "check_logout"),
            (200, 302, "check_logout"),
        ):
            with self.subTest(before=before, after=after):
                runtime = Runtime(discovery_only=True)
                runtime.status = "signed_in"
                runtime.origin = "https://partner.example.org"
                runtime.context = AsyncMock()
                runtime.context.cookies.return_value = [
                    {"name": "session", "value": "test"}
                ]
                runtime._workspace_status = AsyncMock(side_effect=[before, after])
                page = runtime.page = Mock()
                page.url = runtime.origin + "/account"
                page.locator.return_value = AsyncMock()
                page.request.get = AsyncMock(return_value=Mock(status=403))
                control = page.get_by_role.return_value = AsyncMock()
                control.is_visible.return_value = True

                async def logout(page=page, runtime=runtime):
                    page.url = runtime.origin + "/"

                control.click.side_effect = logout
                self.assertEqual(
                    await runtime.sign_out(verify_workspace=True), expected
                )
                self.assertEqual(runtime.status, "idle")


class LocalContract(unittest.TestCase):
    def test_reference_actions_are_local_only(self):
        self.assertEqual(reference_kind(MARGIN), "margin")
        self.assertEqual(reference_kind("http://127.0.0.97:4397"), "journal")
        with patch("reference_apps.browser_args", return_value=[]):
            for origin in (
                None,
                "https://partner.example.org",
                "https://service.example.org",
                "http://127.0.0.1:3000",
            ):
                self.assertIsNone(reference_kind(origin))
        with patch("reference_apps.browser_args", return_value=["test"]):
            self.assertEqual(reference_kind("https://partner.example.org"), "journal")
            self.assertIsNone(reference_kind("https://service.example.org"))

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


class VisitorDiscovery(unittest.IsolatedAsyncioTestCase):
    async def test_discovery_never_signs_or_starts_a_browser(self):
        host = "partner.example.org"
        unknown = Runtime(discovery_only=True)
        listing = {"host": host, "id": SITE}
        callback = {"id": SITE, "callback": "https://" + host + "/auth/agent/callback"}
        with (
            patch("runtime.ISSUER", "https://id.example.org"),
            patch("runtime.call_provider", return_value=listing) as lookup,
            patch("runtime.async_playwright") as browser,
        ):
            self.assertEqual(await unknown.discover(host), "approval_required")
            self.assertEqual(await unknown.sign_in(host), "approval_required")
            self.assertEqual(await unknown.discover(SITE), "unsupported")
            self.assertEqual(unknown.status, "idle")
            with patch("runtime.load_installation", return_value=(SITE, None, {SITE})):
                selected = Runtime()
            lookup.side_effect = [listing, callback, ValueError()]
            self.assertEqual(await selected.discover(host), "ready")
            self.assertEqual(await selected.sign_in(host), "unavailable")
            self.assertIsNone(selected.target)
            self.assertEqual(selected.status, "idle")
            browser.assert_not_called()

    async def test_unpaired_site_stays_idle_and_prompts_for_review(self):
        with patch("runtime.load_installation", return_value=(SITE, None, frozenset())):
            runtime = Runtime()
        host = "partner.example.org"
        value = {"host": host, "id": SITE}
        with (
            patch("runtime.ISSUER", "https://id.example.org"),
            patch("runtime.call_provider", return_value=value) as lookup,
        ):
            for bad in (
                "https://" + host,
                host + "/",
                host + ":443",
                host + "?extra",
                "localhost",
                "127.0.0.1",
            ):
                self.assertEqual(await runtime.sign_in(bad), "unsupported")
            lookup.assert_not_called()
            self.assertEqual(await runtime.sign_in(host), "approval_required")
            self.assertEqual(lookup.call_args.args[1], "/api/visitors?host=" + host)
            self.assertEqual(runtime.status, "idle")
            self.assertIsNone(runtime.page)
            lookup.return_value = {"host": "elsewhere.example.org", "id": SITE}
            self.assertEqual(await runtime.sign_in(host), "unavailable")
            runtime.sites = frozenset([SITE])
            lookup.side_effect = [
                value,
                {
                    "id": SITE,
                    "callback": "https://elsewhere.example.org/auth/agent/callback",
                },
            ]
            self.assertEqual(await runtime.sign_in(host), "unavailable")
            self.assertIsNone(runtime.browser)
            self.assertEqual(runtime.status, "idle")


class ReferenceActions(unittest.IsolatedAsyncioTestCase):
    async def test_no_example_operation_touches_a_partner_page(self):
        tools = {}

        def register(fn):
            tools[fn.__name__] = fn
            return fn

        # Deliberately no page. Refuse all three tools before any browser access.
        runtime = SimpleNamespace(
            lock=asyncio.Lock(),
            status="signed_in",
            origin="https://service.example.org",
        )
        mount(SimpleNamespace(tool=lambda: register), runtime)
        self.assertEqual(
            set(tools),
            {"reference_state", "margin_add_book", "fieldnotes_save_revision"},
        )
        for name, operation in tools.items():
            with self.subTest(tool=name):
                self.assertEqual(await operation(), {"status": "unavailable"})
        self.assertEqual(runtime.status, "signed_in")


class Cancellation(unittest.IsolatedAsyncioTestCase):
    async def test_cancel_over_stdio(self):
        server = StdioServerParameters(
            command=sys.executable, args=[str(Path(__file__).resolve()), "--paused"]
        )
        async with Client(server, read_timeout_seconds=35) as client:
            self.assertEqual(
                {t.name for t in (await client.list_tools()).tools},
                {"agent_status", "agent_sign_in", "agent_sign_out"},
            )

            async def wait_for_status(expected, timeout):
                last = "unknown"
                try:
                    async with asyncio.timeout(timeout):
                        while True:
                            result = await client.call_tool("agent_status", {})
                            last = result.structured_content["status"]
                            if last == expected:
                                return
                            if expected == "waiting_for_test" and task.done():
                                self.fail("Sign-in ended before the fixture paused")
                            await asyncio.sleep(0.05)
                except TimeoutError:
                    self.fail(f"Expected {expected}, last browser state was {last}")

            # Reuse the same transport after cancellation. A stale context or
            # an unreleased sign-in lock would make the second attempt busy.
            for _ in range(2):
                async with asyncio.TaskGroup() as group:
                    task = group.create_task(
                        client.call_tool("agent_sign_in", {"site": SITE})
                    )
                    # Allow the runtime's 25s sign-in deadline to fire first.
                    await wait_for_status("waiting_for_test", 30)
                    task.cancel()
                    with self.assertRaises(asyncio.CancelledError):
                        await task
                await wait_for_status("idle", 12)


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
