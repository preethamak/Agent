import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createOperator, newDevice } from "./operator-helper";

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

test("Owner activity is private and fits small screens", async ({ page }) => {
  await page.goto("/console/activity");
  await expect(page).toHaveURL(/\/console$/);
  await createOperator(page);
  const name = "Z".repeat(60);
  await addAgent(page, name);
  await page.getByRole("link", { name: "View activity" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("listitem")).toContainText("Agent created");
  await expect(page.getByRole("listitem")).toContainText(name);
  await expect(page.locator("dd")).toHaveText(["1", "0", "0"]);
  expect((await page.reload())?.headers()["cache-control"]).toContain(
    "no-store",
  );
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 780 });
    await accessible(page);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});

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

test("A backup passkey recovers the same agent and retires the lost device", async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(75000);
  await page.goto("/console/passkeys");
  await expect(page).toHaveURL(/\/console$/);
  const original = await createOperator(page, "Taylor");
  await addAgent(page, "Juniper");
  const copy = page.getByRole("button", { name: /Copy ID for Juniper/ });
  const before = await copy.getAttribute("title");
  expect(before).toBeTruthy();
  const settings = page.getByRole("link", { name: "Passkeys", exact: true });
  const response = page.waitForResponse(
    (r) =>
      r.request().resourceType() === "document" &&
      new URL(r.url()).pathname === "/console/passkeys",
  );
  await settings.click();
  const headers = (await response).headers();
  expect(headers["cache-control"]).toContain("no-store");
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(headers["referrer-policy"]).toBe("no-referrer");
  const dialog = page.getByRole("dialog");
  const add = button(page, "Add passkey");
  const save = button(page, "Save backup passkey");
  const verify = button(page, "Verify existing passkey");
  const field = page.getByLabel("Passkey name");
  const fit = async () => {
    // A server-action refresh can briefly replace the metadata after the list updates.
    await expect(page).toHaveTitle(/Passkeys/);
    await accessible(page);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  };
  await expect(page.getByText("First passkey", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Remove / })).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  await fit();
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(field).toBeFocused();
  await fit();
  await field.fill("First passkey");
  await verify.click();
  await expect(dialog.getByRole("alert")).toContainText("already have");
  await field.fill("Spare key");
  await verify.click();
  await expect(save).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await add.click();
  await field.fill("Travel key");
  await verify.click();
  await expect(save).toBeVisible();
  await fit();
  await original.presence(false);
  const backup = await newDevice(original.session, "usb");
  await save.click();
  await expect(page.getByRole("status")).toContainText("Backup passkey added");
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await fit();
  await page.setViewportSize({ width: 1280, height: 800 });
  await fit();
  // This synthetic browser keeps its existing session while a fresh sign-in
  // uses only the spare authenticator. No credential material is copied.
  const existing = await browser.newContext({
    storageState: await context.storageState(),
  });
  try {
    const lost = await existing.newPage();
    await lost.goto("/console");
    await expect(button(lost, "Rename Juniper")).toBeVisible();
    await context.clearCookies();
    await page.goto("/console");
    await button(page, "Sign in with passkey").click();
    await expect(copy).toHaveAttribute("title", before!);
    await settings.click();
    await button(page, "Remove First passkey").click();
    await fit();
    await button(page, "Cancel").click();
    await expect(page.getByRole("listitem")).toHaveCount(2);
    await button(page, "Remove First passkey").click();
    await button(page, "Verify and remove").click();
    await expect(page.getByRole("status")).toContainText("Passkey removed");
    await expect(page.getByRole("listitem")).toHaveCount(1);
    await expect(page.getByRole("listitem")).toContainText("Travel key");
    await lost.reload();
    await expect(button(lost, "Sign in with passkey")).toBeVisible();
    await page.getByRole("link", { name: "Agents", exact: true }).click();
    await button(page, "Sign out").click();
    await expect(button(page, "Sign in with passkey")).toBeVisible();
    await backup.presence(false);
    await original.presence(true);
    await button(page, "Sign in with passkey").click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "couldn't verify",
    );
    await expect(copy).toHaveCount(0);
    await original.presence(false);
    await backup.presence(true);
    await button(page, "Sign in with passkey").click();
    await expect(copy).toHaveAttribute("title", before!);
  } finally {
    await existing.close();
  }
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
    await other.goto("/console/activity");
    await expect(other.getByText("No agent changes yet.")).toBeVisible();
    await expect(other.getByText("Sable")).toHaveCount(0);
    await other.goto("/console");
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
    await expect(
      other.getByRole("link", { name: "View activity" }),
    ).toHaveCount(0);
    await other.goto("/console/activity");
    await expect(other).toHaveURL(/\/console$/);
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
