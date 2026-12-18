"""An opt-in, website-specific adapter for the generated account workspace."""

from typing import Literal

from playwright.async_api import Error as BrowserError


async def read_layout(runtime):
    tab = runtime.page
    if tab.url != runtime.origin + "/workspace":
        return None
    if not await tab.locator('[data-agent-session="active"]').is_visible():
        return None
    value = tab.locator('[data-agent-workspace="v1"] [data-agent-layout]')
    if not await value.is_visible():
        return None
    layout = await value.get_attribute("data-agent-layout")
    if layout in ("compact", "comfortable") and await value.inner_text() == layout:
        return layout
    return None


def mount_workspace(app, runtime):
    async def operation(site, layout=None):
        if runtime.lock.locked():
            return {"status": "busy"}
        async with runtime.lock:
            if runtime.status != "signed_in" or runtime.target != site:
                return {"status": "unavailable"}
            attempted = False
            try:
                before = await read_layout(runtime)
                if not before:
                    return {"status": "unavailable"}
                if layout is None or before == layout:
                    return {"status": "verified", "layout": before}
                tab = runtime.page
                form = tab.locator('[data-agent-workspace="v1"] form[method="post"]')
                if await form.get_attribute("action") != "/workspace?layout=" + layout:
                    return {"status": "unavailable"}
                button = form.get_by_role(
                    "button", name="Use " + layout + " layout", exact=True
                )
                if (
                    not await button.is_visible()
                    or tab.url != runtime.origin + "/workspace"
                ):
                    return {"status": "unavailable"}
                attempted = True
                await button.click()
                if await read_layout(runtime) == layout:
                    await tab.reload()
                    if await read_layout(runtime) == layout:
                        return {"status": "verified", "layout": layout}
            except BrowserError:
                pass
            return {"status": "unconfirmed" if attempted else "unavailable"}

    @app.tool()
    async def workspace_layout(site: str) -> dict[str, str]:
        """Read the signed-in account layout for the exact site used to sign in."""
        return await operation(site)

    @app.tool()
    async def workspace_set_layout(
        site: str, layout: Literal["comfortable", "compact"]
    ) -> dict[str, str]:
        """Only on explicit user request, change this account's layout. Never retry unconfirmed writes."""
        return await operation(site, layout)
