import { expect } from "@playwright/test";
import { openRuntime, pairRuntime } from "../packages/runtime/local.mjs";
export async function pairForWebsite(page, directory, siteLabel) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto("/console");
  await button("Create agent").click();
  await page.getByLabel("Agent name").fill("Reader");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create agent" }).click();
  return pairReaderInstallation(page, directory, siteLabel, "Notebook");
}

export async function pairReaderInstallation(
  page,
  directory,
  siteLabel,
  label,
  externalPair,
) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByRole("button", { name: /runtime.*Reader/i }).click();
  await page.getByLabel("Runtime name").fill(label);
  for (const label of [siteLabel].flat()) await page.getByLabel(label).check();
  await button("Create pairing request").click();
  return approveReader(page, directory, externalPair);
}

export async function approveReader(page, directory, externalPair) {
  const dialog = page.getByRole("dialog");
  const button = (name) => page.getByRole("button", { name, exact: true });
  if (externalPair) {
    const choice = dialog.getByText("Pair Python over MCP", { exact: true });
    await choice.focus();
    await page.keyboard.press("Enter");
    await expect(
      dialog.getByLabel("Python pairing command", { exact: true }),
    ).toHaveText("npm run python:pair");
    await expect(
      dialog.getByRole("button", { name: "Copy Python pairing command" }),
    ).toBeVisible();
    expect(
      await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
  }
  const request = await dialog
    .locator('code[aria-label="request ID"]')
    .innerText();
  const paired = externalPair
    ? await externalPair(directory, request)
    : await pairRuntime(request, { test: true, directory });
  await button("Check for proof").click();
  await expect(page.getByTestId("key-fingerprint")).toHaveText(
    paired.fingerprint,
  );
  await page.getByLabel("The fingerprints match").check();
  await button("Approve runtime").click();
  await expect(page.getByText("Runtime paired.")).toBeVisible();
  if (new URL(page.url()).searchParams.has("pair")) {
    await expect(
      dialog.getByRole("link", { name: "View website access" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Create pairing request" }),
    ).toHaveCount(0);
  }
  await button("Close runtime settings").click();
  if (externalPair) return { installation: paired.installation };
  return {
    runtime: await openRuntime(paired.installation, directory),
    installation: paired.installation,
  };
}
