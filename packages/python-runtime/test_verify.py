"""Failure states for the standalone check. The fresh app test uses real browsers."""

import unittest
from unittest.mock import AsyncMock, Mock, patch

from runtime import Runtime
from verify_website import verify

SITE = "11111111-1111-4111-8111-111111111111"
CALLBACK = "http://127.0.0.96:4396/auth/agent/callback"
ACCOUNT = "22222222-2222-4222-8222-222222222222"


class Verification(unittest.IsolatedAsyncioTestCase):
    async def test_mismatch_stops_before_browser_launch(self):
        runtime = Runtime(discovery_only=True)
        runtime.sites = {SITE}
        runtime.resolve = AsyncMock(
            return_value=("ready", (SITE, CALLBACK, "http://127.0.0.96:4396"))
        )
        with patch("runtime.async_playwright") as browser:
            result = await verify(runtime, SITE, CALLBACK.replace("4396", "4397"))
            browser.assert_not_called()
        self.assertEqual(result["status"], "check_registration")
        self.assertEqual(runtime.status, "idle")

    def runtime(self):
        runtime = Mock(sites={SITE})
        runtime.sign_in = AsyncMock(return_value="signed_in")
        runtime.sign_out = AsyncMock(return_value="signed_out")
        runtime.close = AsyncMock()
        runtime.page.locator.return_value.text_content = AsyncMock(
            side_effect=[ACCOUNT, SITE]
        )
        return runtime

    async def test_different_accounts_fail_after_two_logouts(self):
        runtime = self.runtime()
        with patch("verify_website.read_layout", return_value={"layout": "compact"}):
            result = await verify(runtime, SITE, CALLBACK)
        self.assertEqual(
            result,
            {
                "status": "check_account",
                "visits": 2,
                "logout": 2,
                "returningAccount": False,
            },
        )
        runtime.close.assert_awaited_once()

    async def test_local_cleanup_is_not_logout(self):
        runtime = self.runtime()
        runtime.sign_out.return_value = "closed"
        with patch(
            "verify_website.read_layout", return_value={"layout": "comfortable"}
        ):
            result = await verify(runtime, SITE, CALLBACK)
        self.assertEqual(
            result,
            {
                "status": "check_logout",
                "visits": 1,
                "logout": 0,
                "returningAccount": False,
            },
        )
        runtime.sign_in.assert_awaited_once_with(SITE, expected_callback=CALLBACK)
