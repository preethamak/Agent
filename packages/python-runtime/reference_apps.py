"""Optional, site-specific actions for the two local reference websites."""

import re

from playwright.async_api import Error as BrowserError

from runtime import MARGIN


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


async def save_revision(page):
    saved = page.locator('[data-agent-session="active"]')

    async def count():
        match = re.fullmatch(r"Saved revisions: (\d+)", await saved.inner_text())
        if not match:
            raise ValueError("Cannot verify revision")
        return int(match[1])

    before = await count()
    await page.get_by_role("button", name="Save revision", exact=True).click()
    await page.get_by_text(f"Saved revisions: {before + 1}", exact=True).wait_for()
    await page.reload()
    return before, await count()


def mount(app, runtime):
    async def run(margin, action):
        if runtime.lock.locked():
            return {"status": "busy"}
        async with runtime.lock:
            if (
                runtime.status != "signed_in"
                or (runtime.origin == MARGIN) != margin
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
    async def margin_add_book() -> dict[str, str | int]:
        """Add a sample book in the signed-in Margin tab and confirm it after a reload."""
        return await run(True, add_book)

    @app.tool()
    async def fieldnotes_save_revision() -> dict[str, str | int]:
        """Save a revision in the signed-in Fieldnotes tab and confirm it after a reload."""
        return await run(False, save_revision)
