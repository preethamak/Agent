import { browserOptions } from "./browser-options.mjs";
import { chromium } from "@playwright/test";
import { openRuntime, registeredCallback } from "../packages/runtime/local.mjs";
import { validId } from "@agent/registry/proof";
import { marginCallback } from "@agent/identity/development";

const [site, installation] = process.argv.slice(2);
let browser;
let stage = "checking the client registration";
try {
  if (
    !validId(site) ||
    !validId(installation) ||
    (await registeredCallback(site)) !== marginCallback
  )
    throw new Error();
  stage = "opening the paired runtime";
  const runtime = await openRuntime(
    installation,
    process.env.AGENT_TEST_DB === "1" ? process.env.AGENT_TEST_HOME : undefined,
  );
  stage = "opening the browser";
  browser = await chromium.launch({ channel: "chromium", ...browserOptions() });
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(new URL(marginCallback).origin);
  stage = "signing in";
  const status = await runtime.signIn(page, site);
  if (status !== "signed_in") {
    console.error("Margin access:", status);
    process.exitCode = 1;
  } else {
    stage = "adding a book";
    const books = page.getByRole("listitem");
    const before = await books.count();
    const title = "Reading notes, volume " + (before + 1);
    await page.getByLabel("Book title").fill(title);
    await page.getByRole("button", { name: "Add book" }).click();
    // Wait for the submitted form to render the saved list before reloading.
    const updated = page.getByRole("link", {
      name: "All " + (before + 1),
      exact: true,
    });
    await updated.waitFor();
    stage = "checking the stored reading list";
    await page.reload();
    await updated.waitFor();
    if ((await books.count()) !== before + 1) throw new Error();
    await books.first().getByText(title, { exact: true }).waitFor();
    stage = "signing out";
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("link", { name: "Continue with Agent" }).waitFor();
    console.log(
      `Reading list saved. Books ${before} → ${before + 1}. Signed out.`,
    );
  }
} catch {
  console.error(
    "Margin stopped while " +
      stage +
      ". Check the client ID, pairing and running Margin process.",
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
}
