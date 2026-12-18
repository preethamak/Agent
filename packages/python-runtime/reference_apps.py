"""Optional, site-specific actions for the two local reference websites."""

import re

from playwright.async_api import Error as BrowserError

from provider import browser_args
from runtime import MARGIN, site_origin


def reference_kind(origin):
    if origin == MARGIN:
        return "margin"
    # Only the isolated TLS rehearsal maps this reserved host to loopback.
    if origin == "https://partner.example.org" and browser_args():
        return "journal"
    if isinstance(origin, str) and origin.startswith("http://127.0.0."):
        try:
            if site_origin(origin + "/callback") == origin:
                return "journal"
        except ValueError:
            pass
    return None


async def add_book(page):
    books = page.get_by_role("listitem")
    before = await books.count()
    title = f"Python reading notes {before + 1}"
    await page.get_by_label("Book title").fill(title)
    await page.get_by_role("button", name="Add book", exact=True).click()
    await page.get_by_text(title, exact=True).wait_for()
    await page.reload()
    await page.get_by_text(title, exact=True).wait_for()
    return before, await books.count()


async def revision_count(page):
    saved = page.locator('[data-agent-session="active"]')
    match = re.fullmatch(
        r"Saved revisions: (\d+)", await saved.inner_text(timeout=5000)
    )
    if not match:
        raise ValueError("Cannot verify revision")
    return int(match[1])


async def save_revision(page):
    before = await revision_count(page)
    await page.get_by_role("button", name="Save revision", exact=True).click()
    await page.get_by_text(f"Saved revisions: {before + 1}", exact=True).wait_for()
    await page.reload()
    return before, await revision_count(page)


def mount(app, runtime):
    async def run(margin, action):
        if runtime.lock.locked():
            return {"status": "busy"}
        async with runtime.lock:
            if (
                runtime.status != "signed_in"
                or reference_kind(runtime.origin) != ("margin" if margin else "journal")
                or runtime.page.url != runtime.origin + "/workspace"
            ):
                return {"status": "unavailable"}
            try:
                before, after = await action(runtime.page)
                if after != before + 1:
                    raise ValueError("Save unconfirmed")
                return {"status": "verified", "before": before, "after": after}
            except (ValueError, BrowserError):
                return {"status": "unconfirmed"}

    @app.tool()
    async def reference_state() -> dict[str, str | int]:
        """Reload the signed-in example and return only its saved count. Never writes."""
        if runtime.lock.locked():
            return {"status": "busy"}
        async with runtime.lock:
            if runtime.status != "signed_in" or not reference_kind(runtime.origin):
                return {"status": "unavailable"}
            page = runtime.page
            expected = runtime.origin + "/workspace"
            if page.url != expected:
                return {"status": "unavailable"}
            try:
                await page.reload(timeout=10000)
                if page.url != expected:
                    return {"status": "unavailable"}
                if runtime.origin == MARGIN:
                    await page.get_by_label("Book title").wait_for(timeout=5000)
                    count = await page.get_by_role("listitem").count()
                    return {"status": "verified", "books": count}
                return {"status": "verified", "revisions": await revision_count(page)}
            except (ValueError, BrowserError):
                return {"status": "unconfirmed"}

    @app.tool()
    async def margin_add_book() -> dict[str, str | int]:
        """Add a sample book in the signed-in Margin tab and confirm it after a reload."""
        return await run(True, add_book)

    @app.tool()
    async def fieldnotes_save_revision() -> dict[str, str | int]:
        """Save a revision in the signed-in Fieldnotes tab and confirm it after a reload."""
        return await run(False, save_revision)
