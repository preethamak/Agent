"""One trusted installation and one isolated browser per local task."""

import asyncio
import base64
import json
import re
import time
from urllib.parse import urljoin, urlsplit

import anyio
from playwright.async_api import Error as BrowserError
from playwright.async_api import TimeoutError as BrowserTimeout
from playwright.async_api import async_playwright

from enrollment import call_provider, encode, load_installation, require_id
from provider import CONSOLE, ISSUER, browser_args

MARGIN = "http://margin.localhost:4321"
JOURNAL = re.compile(
    r"http://127\.0\.0\.(?:[4-9]|[1-9][0-9]):[1-9][0-9]{3,4}(?:/[A-Za-z0-9_-]+)+"
)


def partner_origin(callback):
    suffix = "/auth/agent/callback"
    if (
        not isinstance(callback, str)
        or len(callback) > 180
        or not callback.endswith(suffix)
    ):
        return None
    origin = callback.removesuffix(suffix)
    if not re.fullmatch(
        r"https://(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", origin
    ):
        return None
    labels = origin.removeprefix("https://").split(".")
    if labels[-1] in {
        "localhost",
        "internal",
        "local",
        "test",
        "invalid",
        "example",
        "onion",
        "arpa",
    } or any(label.startswith("xn--") for label in labels):
        return None
    return origin


def site_origin(callback):
    partner = partner_origin(callback)
    if partner and ISSUER.startswith("https://"):
        return partner
    if callback == MARGIN + "/auth/agent/callback":
        return MARGIN
    if not JOURNAL.fullmatch(callback) or len(callback) > 180:
        raise ValueError("Unsupported website")
    url = urlsplit(callback)
    if url.port < 1024 or url.path in {
        "/auth/agent/start",
        "/workspace",
        "/logout",
        "/pending",
    }:
        raise ValueError("Unsupported callback")
    return "http://" + url.netloc


def checked_challenge(payload, target, site, callback):
    if not isinstance(payload, str) or not re.fullmatch(
        r"[a-zA-Z0-9_-]{1,4096}", payload
    ):
        raise ValueError("Invalid challenge")
    data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    now = int(time.time() * 1000)
    if (
        data["issuer"] != ISSUER
        or data["site"] != site
        or data["redirect"] != callback
        or data["scope"] != "openid"
        or not re.fullmatch(r"[a-zA-Z0-9_-]{1,160}", data["uid"])
        or target != ISSUER + "/confirm/" + data["uid"]
        or not re.fullmatch("[a-f0-9]{48}", data["nonce"])
        or type(data["expires"]) is not int
        or data["expires"] > now + 65000
    ):
        raise ValueError("Unexpected sign-in context")
    if data["expires"] <= now:
        raise TimeoutError()
    return payload.encode()


def on_site(url, origin):
    """Match the exact configured origin of a browser-serialized URL."""
    return bool(origin and url.startswith(origin + "/"))


async def active_landing(page, origin):
    if not on_site(page.url, origin):
        return False
    try:
        await page.locator('[data-agent-session="active"]').wait_for(
            state="visible", timeout=3000
        )
    except BrowserTimeout:
        return False
    return on_site(page.url, origin)


class Runtime:
    def __init__(self, *, discovery_only=False):
        if discovery_only:
            self.installation, self._key, self.sites = None, None, frozenset()
        else:
            self.installation, self._key, self.sites = load_installation()
        self.target = None
        self.review_code = None
        self.driver = self.browser = self.context = self.page = None
        self.origin = None
        self.status = "idle"
        self.lock = asyncio.Lock()

    async def close(self):
        # Preserve cancellation, but finish closing our own resources first.
        with anyio.CancelScope(shield=True):
            for resource in (self.context, self.browser, self.driver):
                if resource:
                    try:
                        if resource is self.driver:
                            await resource.stop()
                        else:
                            await resource.close()
                    except BrowserError:
                        pass
            self.driver = self.browser = self.context = self.page = None
            self.review_code = None
            self.origin = self.target = None
            self.status = "idle"

    async def resolve(self, site):
        """Look up public support and local scope without opening a browser or signing."""
        if not isinstance(site, str):
            return "unsupported", None
        expected = None
        if site not in self.sites:
            if not ISSUER.startswith("https://"):
                return "unsupported", None
            expected = partner_origin("https://" + site + "/auth/agent/callback")
            if not expected:
                return "unsupported", None
            result = await asyncio.to_thread(
                call_provider, CONSOLE, "/api/visitors?host=" + site
            )
            if not isinstance(result, dict) or result.get("host") != site:
                return "unavailable", None
            site = require_id(result.get("id"))
            if site not in self.sites:
                return "approval_required", None
        registration = await asyncio.to_thread(
            call_provider, ISSUER, "/development/clients/" + site
        )
        if not isinstance(registration, dict) or registration.get("id") != site:
            return "unsupported", None
        callback = registration["callback"]
        origin = site_origin(callback)
        if expected and origin != expected:
            return "unavailable", None
        return "ready", (site, callback, origin)

    async def discover(self, site):
        if self.lock.locked() or self.context:
            return "busy"
        async with self.lock:
            try:
                async with asyncio.timeout(14):
                    status, _ = await self.resolve(site)
                    return status
            except (ValueError, KeyError, TypeError, OSError):
                return "unavailable"

    async def sign_in(self, site, *, expected_callback=None):
        if self.lock.locked() or self.context:
            return "busy"
        async with self.lock:
            self.status = "connecting"
            try:
                async with asyncio.timeout(25):
                    status, resolved = await self.resolve(site)
                    if not resolved:
                        return status
                    self.target = site
                    site, callback, self.origin = resolved
                    if expected_callback is not None and expected_callback != callback:
                        return "check_registration"
                    self.driver = await async_playwright().start()
                    self.browser = await self.driver.chromium.launch(
                        channel="chromium", args=browser_args()
                    )
                    self.context = await self.browser.new_context(
                        service_workers="block"
                    )
                    self.context.set_default_timeout(5000)
                    self.page = await self.context.new_page()
                    result = await self._sign_in(site, callback)
                    if result in ("signed_in", "pending"):
                        self.status = result
                    return result
            except TimeoutError:
                return "expired"
            except BrowserError:
                return "browser_unavailable"
            except (ValueError, KeyError, TypeError, OSError):
                return "unavailable"
            finally:
                if self.status == "connecting":
                    await self.close()

    async def _entry(self):
        page = self.page
        link = page.get_by_role("link", name="Continue with Agent", exact=True)
        for path in ("/", "/account", "/login"):
            url = self.origin + path
            await page.goto(url)
            if page.url != url:
                return None
            if path != "/":
                try:
                    await link.first.wait_for(state="visible", timeout=3000)
                except BrowserTimeout:
                    continue
            if await link.count():
                if (
                    page.url != url
                    or await link.count() != 1
                    or await link.get_attribute("href") != "/auth/agent/start"
                ):
                    return None
                return link
        return None

    async def _sign_in(self, site, callback):
        page = self.page
        link = await self._entry()
        if link is None:
            return "unsupported"
        await link.click()
        target = page.url
        if not target.startswith(ISSUER + "/confirm/"):
            return "unavailable"
        payload = await page.locator("output").text_content()
        message = checked_challenge(payload, target, site, callback)
        proof = await self.context.request.post(
            target,
            data={
                "installation": self.installation,
                "signature": encode(self._key.sign(message)),
            },
            max_redirects=0,
        )
        if proof.status == 403:
            return "denied"
        if proof.status not in (302, 303) or not proof.headers.get("location"):
            return "unavailable"
        resume = urljoin(ISSUER, proof.headers["location"])
        if not resume.startswith(ISSUER + "/"):
            return "unavailable"
        await page.goto(resume)
        if (
            page.url == self.origin + "/pending"
            and await page.locator('[data-agent-session="pending"]').is_visible()
        ):
            marker = page.locator("[data-agent-review]")
            if await marker.count() == 1 and await marker.is_visible():
                code = await marker.inner_text()
                if re.fullmatch("[A-F0-9]{12}", code):
                    self.review_code = code
            return "pending"
        return "signed_in" if await active_landing(page, self.origin) else "denied"

    async def _workspace_status(self, cookies):
        probe = await self.driver.request.new_context(
            storage_state={"cookies": cookies, "origins": []}, timeout=8000
        )
        try:
            response = await probe.get(self.origin + "/workspace", max_redirects=0)
            return response.status
        finally:
            await probe.dispose()

    async def sign_out(self, *, verify_workspace=False):
        if self.lock.locked():
            return "busy"
        async with self.lock:
            if not self.context:
                return "idle"
            try:
                if (
                    self.status == "signed_in"
                    and self.page
                    and await active_landing(self.page, self.origin)
                ):
                    if verify_workspace:
                        workspace = self.origin + "/workspace"
                        cookies = await self.context.cookies(workspace)
                        if not cookies or await self._workspace_status(cookies) != 200:
                            return "check_logout"
                    await self.page.get_by_role(
                        "button", name="Sign out", exact=True
                    ).click()
                    if self.page.url == self.origin + "/" and (
                        await self.page.get_by_role(
                            "link", name="Continue with Agent", exact=True
                        ).is_visible()
                        or await self._entry() is not None
                    ):
                        if verify_workspace:
                            response = await self.page.request.get(
                                workspace, max_redirects=0, timeout=8000
                            )
                            if (
                                response.status != 403
                                or await self._workspace_status(cookies) != 403
                            ):
                                return "check_logout"
                        return "signed_out"
                return "closed"
            except BrowserError:
                return "closed"
            finally:
                await self.close()
