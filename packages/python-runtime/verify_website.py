"""Check a paired installation against a generated Next.js site in fresh browsers."""

import asyncio
import json
import os
import sys

from playwright.async_api import Error as BrowserError

from enrollment import require_id
from runtime import Runtime, site_origin
from workspace import read_layout


async def verify(runtime, site, callback):
    report = {
        "status": "check_registration",
        "visits": 0,
        "logout": 0,
        "returningAccount": False,
    }
    previous = None
    try:
        if require_id(site) not in runtime.sites:
            return report
        if (
            not isinstance(callback, str)
            or callback != site_origin(callback) + "/auth/agent/callback"
        ):
            return report
        for _ in range(2):
            status = await runtime.sign_in(site, expected_callback=callback)
            if status != "signed_in":
                report["status"] = status
                if status == "pending" and runtime.review_code:
                    report["reviewCode"] = runtime.review_code
                return report
            report["visits"] += 1
            report["status"] = "check_account"
            try:
                if not await read_layout(runtime):
                    return report
                account = require_id(
                    await runtime.page.locator("[data-agent-account]").text_content()
                )
                if previous is not None and account != previous:
                    return report
                previous = account
            finally:
                if await runtime.sign_out(verify_workspace=True) == "signed_out":
                    report["logout"] += 1
                else:
                    report["status"] = "check_logout"
            if report["status"] == "check_logout":
                return report
        report.update(status="verified", returningAccount=True)
    except (ValueError, TypeError, KeyError, OSError, BrowserError):
        pass
    finally:
        await runtime.close()
    return report


def main():
    try:
        client = Runtime()
    except (ValueError, TypeError, KeyError, OSError):
        return {"status": "check_installation"}
    return asyncio.run(
        verify(client, os.getenv("AGENT_CLIENT_ID"), os.getenv("AGENT_CALLBACK"))
    )


if __name__ == "__main__":
    result = main()
    print(json.dumps(result, separators=(",", ":")))
    sys.exit(0 if result["status"] == "verified" else 1)
