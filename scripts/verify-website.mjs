// Run from a trusted Agent checkout with a dedicated synthetic Node installation.
import { chromium } from "@playwright/test";
import { openRuntime, registeredCallback } from "../packages/runtime/local.mjs";
import { validId } from "@agent/registry/proof";
import { resolve } from "node:path";

export async function verifyWebsite({ id, callback, installation, directory }) {
  const report = {
    status: "failed",
    visits: 0,
    logout: 0,
    returningAccount: false,
  };
  let browser, previous;
  try {
    if (
      !validId(id) ||
      !validId(installation) ||
      !callback ||
      !callback.endsWith("/auth/agent/callback") ||
      (await registeredCallback(id)) !== callback
    )
      return { ...report, status: "check_registration" };
    const runtime = await openRuntime(installation, directory);
    const { origin } = new URL(callback);
    browser = await chromium.launch({ channel: "chromium" });
    for (let i = 0; i < 2; i++) {
      const tab = await browser.newPage({ serviceWorkers: "block" });
      tab.setDefaultTimeout(8000);
      try {
        await tab.goto(origin + "/");
        const link = tab.getByRole("link", {
          name: "Continue with Agent",
          exact: true,
        });
        if (
          tab.url() !== origin + "/" ||
          (await link.count()) !== 1 ||
          (await link.getAttribute("href")) !== "/auth/agent/start" ||
          !(await link.isVisible())
        )
          return { ...report, status: "check_button" };
        const outcome = await runtime.signIn(tab, id);
        if (outcome === "pending") {
          const marker = tab.locator("[data-agent-review]");
          if ((await marker.count()) === 1 && (await marker.isVisible())) {
            const reviewCode = await marker.innerText();
            if (/^[A-F0-9]{12}$/.test(reviewCode))
              return { ...report, status: outcome, reviewCode };
          }
        }
        if (outcome !== "signed_in") return { ...report, status: outcome };
        report.visits++;
        const account = await tab.locator("[data-agent-account]").textContent();
        if (!validId(account) || (i === 1 && account !== previous))
          return { ...report, status: "check_account" };
        previous = account;
        await tab
          .getByRole("button", { name: "Sign out", exact: true })
          .click();
        if (
          tab.url() !== origin + "/" ||
          (await tab.goto(origin + "/workspace")).status() !== 403
        )
          return { ...report, status: "check_logout" };
        report.logout++;
      } finally {
        await tab.close();
      }
    }
    return { ...report, status: "verified", returningAccount: true };
  } catch {
    return report;
  } finally {
    await browser?.close();
  }
}

if (import.meta.main) {
  const report = await verifyWebsite({
    id: process.env.AGENT_CLIENT_ID,
    callback: process.env.AGENT_CALLBACK,
    installation: process.env.AGENT_INSTALLATION,
    directory: resolve(import.meta.dirname, "../.local/installations"),
  });
  console.log(JSON.stringify(report));
  if (report.status !== "verified") process.exitCode = 1;
}
