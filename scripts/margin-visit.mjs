import { chromium } from "@playwright/test";
import { openRuntime, registeredCallback } from "../packages/runtime/local.mjs";
import { validId } from "@agent/registry/proof";
import { marginCallback } from "@agent/identity/development";

const [site, installation] = process.argv.slice(2);
let browser;
try {
  if (
    !validId(site) ||
    !validId(installation) ||
    (await registeredCallback(site)) !== marginCallback
  )
    throw new Error();
  const runtime = await openRuntime(
    installation,
    process.env.AGENT_TEST_DB === "1" ? process.env.AGENT_TEST_HOME : undefined,
  );
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(new URL(marginCallback).origin);
  const status = await runtime.signIn(page, site);
  if (status !== "signed_in") {
    console.error("Margin access:", status);
    process.exitCode = 1;
  } else {
    const books = page.getByRole("listitem");
    const before = await books.count();
    const title = "Reading notes, volume " + (before + 1);
    await page.getByLabel("Book title").fill(title);
    await page.getByRole("button", { name: "Add book" }).click();
    await page.reload();
    if (
      (await books.count()) !== before + 1 ||
      !(await books.first().getByText(title, { exact: true }).isVisible())
    )
      throw new Error();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("link", { name: "Continue with Agent" }).waitFor();
    console.log(
      `Reading list saved. Books ${before} → ${before + 1}. Signed out.`,
    );
  }
} catch {
  console.error("Check the client ID, pairing and running Margin process.");
  process.exitCode = 1;
} finally {
  await browser?.close();
}
