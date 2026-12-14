import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createOperator } from "./operator-helper";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function addAgent(page: Page, name: string) {
  await button(page, "Create agent").click();
  await page.getByLabel("Agent name").fill(name);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create agent" })
    .click();
  await expect(button(page, "Rename " + name)).toBeVisible();
}
async function accessible(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
}

test("Operator returns with a passkey after sign-out and clearing browser data", async ({
  page,
  context,
}) => {
  await createOperator(page);
  await addAgent(page, "Juniper");
  const identifier = page.getByRole("button", { name: /Copy ID for Juniper/ });
  const id = await identifier.getAttribute("title");
  expect(id).toBeTruthy();
  await button(page, "Sign out").click();
  await expect(button(page, "Sign in with passkey")).toBeVisible();
  await context.clearCookies();
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await expect(page.getByText("Juniper")).toHaveCount(0);
  await button(page, "Sign in with passkey").click();
  await expect(identifier).toHaveAttribute("title", id!);
});

test("An owner can grant and revoke an editor while an edit is open", async ({
  page,
  browser,
}) => {
  await createOperator(page, "Devon");
  await addAgent(page, "Sable");
  const other = await browser.newPage();
  try {
    await createOperator(other, "Robin");
    await expect(other.getByText("Sable")).toHaveCount(0);
    await button(other, "Team").click();
    const id = await other.getByRole("dialog").locator("code").innerText();
    await button(page, "Team").click();
    await page.getByLabel("Operator ID", { exact: true }).fill(id);
    await button(page, "Add editor").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await button(page, "Team").click();
    await expect(button(page, "Remove Robin")).toBeVisible();
    await other.reload();
    await button(other, "Team").click();
    const switcher = other.getByLabel("Active workspace");
    const team = await switcher
      .getByRole("option", { name: /Devon/ })
      .getAttribute("value");
    await switcher.selectOption(team!);
    await expect(button(other, "Rename Sable")).toBeVisible();
    await button(other, "Team").click();
    await expect(button(other, "Add editor")).toHaveCount(0);
    await expect(other.getByText(/Contact the owner/)).toBeVisible();
    await button(other, "Close team settings").click();
    await button(other, "Rename Sable").click();
    await other.getByLabel("Agent name").fill("Outdated");
    await button(page, "Remove Robin").click();
    await button(page, "Confirm removal").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await button(other, "Rename agent").click();
    await expect(other.getByRole("dialog").getByRole("alert")).toContainText(
      /Refresh/,
    );
    await other.reload();
    await expect(button(other, "Sign in with passkey")).toBeVisible();
    await expect(other.getByText("Sable")).toHaveCount(0);
    await page.reload();
    await expect(button(page, "Rename Sable")).toBeVisible();
  } finally {
    await other.close();
  }
});
test("Sign-in, account creation and team settings are accessible on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/console");
  await accessible(page);
  await button(page, "Create operator account").click();
  await expect(page.getByLabel("Display name")).toBeFocused();
  await accessible(page);
  await page.getByLabel("Display name").fill("     ");
  await button(page, "Create passkey").click();
  await expect(page.locator("form").getByRole("alert")).toContainText(/letter/);
  await button(page, "Back to sign in").click();
  await createOperator(page);
  await button(page, "Team").click();
  await accessible(page);
  const panel = page.getByRole("dialog");
  expect(await panel.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
    true,
  );
  await page.keyboard.press("Escape");
  await expect(panel).not.toBeVisible();
  await expect(button(page, "Team")).toBeFocused();
});
