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
