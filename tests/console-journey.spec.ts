import { test, expect } from "@playwright/test";
import { addTestPasskey, createOperator } from "./operator-helper";
test("Website owners return to registration after passkey creation", async ({
  page,
}) => {
  await addTestPasskey(page);
  await page.goto("/console");
  await page.getByRole("link", { name: "Add to website" }).click();
  await page.getByRole("button", { name: "Create operator account" }).click();
  await page.getByLabel("Display name").fill("Site owner");
  await page.getByRole("button", { name: "Create passkey" }).click();
  await expect(page).toHaveURL(/\/websites$/);
  await expect(page.getByLabel("Application name")).toBeVisible();
});
test("Account security shows real passkeys and protects signed-out views", async ({
  page,
}) => {
  await page.goto("/console/security");
  await expect(page).toHaveURL(/\/console$/);
  await createOperator(page);
  await page.getByRole("link", { name: "Account security" }).click();
  await expect(page.getByRole("heading", { name: "1 passkey" })).toBeVisible();
  await expect(page.getByText("No other active sessions")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign out other sessions" }),
  ).toHaveCount(0);
  expect((await page.reload())?.headers()["cache-control"]).toContain(
    "no-store",
  );
});

test("An owner can find and cancel a pending pairing from the mobile access overview", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/console/access");
  await expect(page).toHaveURL(/\/console$/);
  await createOperator(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Create agent").click();
  await page.getByLabel("Agent name").fill("Cedar");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create agent" })
    .click();
  await button("Pair runtime for Cedar").click();
  await page.getByLabel("Runtime name").fill("Laptop");
  await page.getByLabel("Board", { exact: true }).check();
  await button("Create pairing request").click();
  await expect(button("Check for proof")).toBeVisible();
  await button("Close runtime settings").click();
  await page.getByRole("link", { name: "Website access", exact: true }).click();
  await expect(page.getByText("Cedar · Laptop")).toBeVisible();
  await page.getByLabel("Find access").fill("notes");
  await button("Search").click();
  await expect(page.getByText("No matching access")).toBeVisible();
  await page.getByRole("link", { name: "Clear" }).click();
  await page.getByText("Cancel pairing", { exact: true }).click();
  await button("Confirm cancellation").click();
  await expect(page.getByText("No runtimes connected")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
