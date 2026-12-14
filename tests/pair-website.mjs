import { expect } from "@playwright/test";
import { openRuntime, pairRuntime } from "../packages/runtime/local.mjs";
export async function pairForWebsite(page, directory, siteLabel) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto("/console");
  await button("Create agent").click();
  await page.getByLabel("Agent name").fill("Reader");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create agent" }).click();
  await button("Pair runtime for Reader").click();
  await page.getByLabel("Runtime name").fill("Notebook");
  await page.getByLabel(siteLabel).check();
  await button("Create pairing request").click();
  const request = await dialog
    .locator('code[aria-label="request ID"]')
    .innerText();
  const paired = await pairRuntime(request, { test: true, directory });
  await button("Check for proof").click();
  await expect(page.getByTestId("key-fingerprint")).toHaveText(
    paired.fingerprint,
  );
  await page.getByLabel("The fingerprints match").check();
  await button("Approve runtime").click();
  await expect(page.getByText("Runtime paired.")).toBeVisible();
  await button("Close runtime settings").click();
  return {
    runtime: await openRuntime(paired.installation, directory),
    installation: paired.installation,
  };
}
