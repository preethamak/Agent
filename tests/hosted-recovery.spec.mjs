import { test, expect } from "@playwright/test";
import { addTestPasskey, newDevice } from "./operator-helper.ts";

test("Hosted recovery preserves the agent and retires the original passkey", async ({
  page,
  context,
}) => {
  test.skip(
    process.env.AGENT_LIVE_RECOVERY !== "1",
    "Creates a disposable hosted operator",
  );
  test.setTimeout(150000);
  const origin = "https://agent-wine-ten-57.vercel.app";
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const settings = page.getByRole("link", { name: "Passkeys", exact: true });
  await page.goto(origin + "/console");
  await expect(page).toHaveURL(origin + "/console");
  const first = await addTestPasskey(page);
  await btn("Create a free account").click();
  await page.getByLabel("Display name").fill("Synthetic recovery rehearsal");
  await btn("Create passkey").click();
  await btn("Create agent").click();
  await page.getByLabel("Agent name").fill("Juniper");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create agent", exact: true })
    .click();
  const identity = page.getByRole("button", { name: /Copy ID for Juniper/ });
  const before = await identity.getAttribute("title");
  expect(Boolean(before)).toBe(true);
  async function sameAgent() {
    await expect(identity).toBeVisible({ timeout: 20000 });
    expect((await identity.getAttribute("title")) === before).toBe(true);
  }
  await settings.click();
  await btn("Add passkey").click();
  await page.getByLabel("Passkey name").fill("QA backup");
  await btn("Verify existing passkey").click();
  await expect(btn("Save backup passkey")).toBeVisible({ timeout: 15000 });
  await first.presence(false);
  const spare = await newDevice(first.session, "usb");
  await btn("Save backup passkey").click();
  await expect(page.getByRole("status")).toContainText("Backup passkey added", {
    timeout: 15000,
  });
  console.log("BACKUP_ADDED");
  await context.clearCookies();
  await page.goto(origin + "/console");
  await btn("Sign in with passkey").click();
  await sameAgent();
  console.log("BACKUP_RECOVERED");
  await settings.click();
  await btn("Remove First passkey").click();
  await btn("Verify and remove").click();
  await expect(page.getByRole("status")).toContainText("Passkey removed", {
    timeout: 15000,
  });
  await context.clearCookies();
  await page.goto(origin + "/console");
  await spare.presence(false);
  await first.presence(true);
  await btn("Sign in with passkey").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "couldn't verify",
    { timeout: 15000 },
  );
  await expect(identity).toHaveCount(0);
  console.log("RETIRED_KEY_DENIED");
  await first.presence(false);
  await spare.presence(true);
  await btn("Sign in with passkey").click();
  await sameAgent();
  await btn("Sign out").click();
  await expect(btn("Sign in with passkey")).toBeVisible({ timeout: 15000 });
  console.log("BACKUP_RETURNED");
});
