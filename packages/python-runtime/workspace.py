"""An opt-in, website-specific adapter for the generated account workspace."""

import re
from typing import Literal

from playwright.async_api import Error as BrowserError


async def read_layout(runtime):
    tab = runtime.page
    if tab.url != runtime.origin + "/workspace":
        return None
    if not await tab.locator('[data-agent-session="active"]').is_visible():
        return None
    workspace = tab.locator('[data-agent-workspace="v1"]')
    value = workspace.locator("[data-agent-layout]")
    if not await value.is_visible():
        return None
    layout = await value.get_attribute("data-agent-layout")
    if layout not in ("compact", "comfortable") or await value.inner_text() != layout:
        return None
    proposal = workspace.locator("[data-agent-change]")
    if await proposal.count() == 0:
        return {"status": "verified", "layout": layout}
    if not await proposal.is_visible():
        return None
    requested = await proposal.get_attribute("data-agent-change")
    reference = await proposal.get_attribute("data-agent-request")
    if requested not in ("compact", "comfortable") or not re.fullmatch(
        r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", reference or ""
    ):
        return None
    return {
        "status": "approval_required",
        "layout": layout,
        "requested": requested,
        "request": reference,
    }


def mount_workspace(app, runtime):
    async def operation(site, layout=None):
        if runtime.lock.locked():
            return {"status": "busy"}
        async with runtime.lock:
            if runtime.status != "signed_in" or runtime.target != site:
                return {"status": "unavailable"}
            attempted = False
            try:
                tab = runtime.page
                if tab.url != runtime.origin + "/workspace":
                    return {"status": "unavailable"}
                # A decision or role change can happen in the owner's terminal.
                await tab.reload()
                before = await read_layout(runtime)
                if not before:
                    return {"status": "unavailable"}
                if layout is None or before["layout"] == layout or "request" in before:
                    return before
                form = tab.locator('[data-agent-workspace="v1"] form[method="post"]')
                if await form.count() != 1:
                    return {"status": "unavailable"}
                action = await form.get_attribute("action")
                if action == "/workspace?layout=" + layout:
                    verb = "Use"
                elif action == "/workspace?request=" + layout:
                    verb = "Request"
                else:
                    return {"status": "unavailable"}
                button = form.get_by_role(
                    "button", name=f"{verb} {layout} layout", exact=True
                )
                if (
                    not await button.is_visible()
                    or tab.url != runtime.origin + "/workspace"
                ):
                    return {"status": "unavailable"}
                # Both documents use /workspace. Wait for the POST redirect to
                # commit before reading it. Reloading the old page can cancel it.
                async with tab.expect_navigation(
                    wait_until="domcontentloaded"
                ) as submitted:
                    attempted = True
                    await button.click()
                response = await submitted.value
                if (
                    response
                    and response.status == 200
                    and response.request.method == "GET"
                    and tab.url == runtime.origin + "/workspace"
                ):
                    after = await read_layout(runtime)
                    if after and after.get("requested") == layout:
                        return after
                    if after == {"status": "verified", "layout": layout}:
                        await tab.reload()
                        if await read_layout(runtime) == after:
                            return after
            except BrowserError:
                pass
            return {"status": "unconfirmed" if attempted else "unavailable"}

    @app.tool()
    async def workspace_layout(site: str) -> dict[str, str]:
        """Read the current layout and any pending owner review. Never resubmits a request."""
        return await operation(site)

    @app.tool()
    async def workspace_set_layout(
        site: str, layout: Literal["comfortable", "compact"]
    ) -> dict[str, str]:
        """On explicit request, set or propose a layout. Wait for owner review on approval_required. Never retry an unconfirmed write."""
        return await operation(site, layout)
