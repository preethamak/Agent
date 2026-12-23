"""Browser regression for the workspace form's same-URL redirect."""

import asyncio
import unittest
from types import SimpleNamespace

from playwright.async_api import async_playwright

from workspace import mount_workspace

REQUEST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"


class Proposal(unittest.IsolatedAsyncioTestCase):
    async def test_delayed_redirect_is_observed_without_resubmission(self):
        tools = {}
        submissions = []
        pending = False

        def register(fn):
            tools[fn.__name__] = fn
            return fn

        async def website(reader, writer):
            nonlocal pending
            try:
                head = await reader.readuntil(b"\r\n\r\n")
                verb, path, _ = head.split(b"\r\n", 1)[0].split()
                if verb == b"POST":
                    submissions.append(path)
                    pending = True
                    await asyncio.sleep(0.2)
                    writer.write(
                        b"HTTP/1.1 303 See Other\r\nLocation: /workspace\r\nConnection: close\r\n\r\n"
                    )
                else:
                    control = (
                        f'<p data-agent-change="compact" data-agent-request="{REQUEST}">Pending</p>'
                        if pending
                        else '<form method="post" action="/workspace?request=compact"><button>Request compact layout</button></form>'
                    )
                    writer.write(
                        (
                            "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: text/html\r\n\r\n"
                            '<main data-agent-session="active"><div data-agent-workspace="v1">'
                            '<span data-agent-layout="comfortable">comfortable</span>'
                            + control
                            + "</div></main>"
                        ).encode()
                    )
                await writer.drain()
            except asyncio.IncompleteReadError:
                pass
            finally:
                writer.close()
                await writer.wait_closed()

        async with (
            await asyncio.start_server(website, "127.0.0.1", 0) as server,
            async_playwright() as playwright,
        ):
            origin = f"http://127.0.0.1:{server.sockets[0].getsockname()[1]}"
            async with await playwright.chromium.launch(channel="chromium") as browser:
                tab = await browser.new_page()
                runtime = SimpleNamespace(
                    page=tab,
                    lock=asyncio.Lock(),
                    status="signed_in",
                    target="demo",
                    origin=origin,
                )
                mount_workspace(SimpleNamespace(tool=lambda: register), runtime)
                await tab.goto(origin + "/workspace")
                expected = {
                    "status": "approval_required",
                    "layout": "comfortable",
                    "requested": "compact",
                    "request": REQUEST,
                }
                for _ in range(3):
                    self.assertEqual(
                        await tools["workspace_set_layout"]("demo", "compact"), expected
                    )
                    self.assertEqual(await tools["workspace_layout"]("demo"), expected)
                self.assertEqual(submissions, [b"/workspace?request=compact"])
                pending = False
                self.assertEqual(
                    await tools["workspace_layout"]("demo"),
                    {"status": "verified", "layout": "comfortable"},
                )
                self.assertEqual(len(submissions), 1)
