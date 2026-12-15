import { browserOptions } from "./browser-options.mjs";
import { chromium } from "@playwright/test";
import { openRuntime, registeredCallback } from "../packages/runtime/local.mjs";
import { validId } from "@agent/registry/proof";
const [site, installation] = process.argv.slice(2);
let browser;
try {
  if (!validId(site) || !validId(installation)) throw new Error();
  const runtime = await openRuntime(
    installation,
    process.env.AGENT_TEST_DB === "1" ? process.env.AGENT_TEST_HOME : undefined,
  );
  const callback = await registeredCallback(site);
  if (!callback) throw new Error();
  browser = await chromium.launch({ channel: "chromium", ...browserOptions() });
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(new URL(callback).origin);
  const status = await runtime.signIn(page, site);
  if (status === "signed_in") {
    const count = page.locator('[data-agent-session="active"]');
    const before = Number((await count.innerText()).split(": ")[1]);
    await page.getByRole("button", { name: "Save revision" }).click();
    // Wait for the POST redirect before independently verifying persistence.
    const updated = "Saved revisions: " + (before + 1);
    await page.getByText(updated, { exact: true }).waitFor();
    await page.reload();
    if ((await count.innerText()) !== updated) throw new Error();
    console.log(`Journal saved. Revisions ${before} → ${before + 1}`);
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("link", { name: "Continue with Agent" }).waitFor();
  } else {
    console.error("Journal access:", status);
    process.exitCode = 1;
  }
} catch {
  console.error(
    "Visit failed. Check the running demo, approved installation and Chromium setup.",
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
}
