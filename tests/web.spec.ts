import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
for (const width of [360, 768, 1440]) {
  test("Studio at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const response = await page.goto("/integrate");
    expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
    await page.getByLabel("Application name").fill("Atlas Books");
    await page.getByLabel("Website origin").fill("https://books.example");
    await expect(
      page.getByText("https://books.example/auth/agent/callback", {
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Light" }).click();
    const start = page.getByRole("button", { name: "Continue with Agent" });
    await expect(start).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await start.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Continue as Atlas?")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await start.click();
    await page.getByRole("button", { name: "Allow preview" }).click();
    await expect(page.getByText("Preview complete")).toBeVisible();
    await page.getByRole("button", { name: "Start over" }).click();
    await page.getByRole("button", { name: "React", exact: true }).click();
    await expect(page.locator("pre")).toContainText(
      'import "@agent/react/button.css"',
    );
    await expect(page.locator("pre")).toContainText(
      '<ContinueWithAgent theme="light" />',
    );
    await expect(
      page.getByRole("link", { name: "Install the React package" }),
    ).toHaveAttribute("href", "/docs#sdk");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.locator("pre")).toContainText(
      "https://books.example/auth/agent/callback",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
}
test("Invalid input never generates an actionable preview", async ({
  page,
}) => {
  await page.goto("/integrate");
  for (const origin of [
    "http://books.example",
    "https://books.example/path",
    "",
    "https://books.example?query",
  ]) {
    await page.getByLabel("Website origin").fill(origin);
    await expect(
      page.getByRole("button", { name: "Continue with Agent" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Copy code" }),
    ).toBeDisabled();
  }
});
test("Keyboard and accessibility checks", async ({ page }) => {
  await page.goto("/integrate");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Setup guide" })).toBeFocused();
  for (let step = 0; step < 3; step++) {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      results.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
    ).toEqual([]);
    if (step < 2)
      await page
        .getByRole("button", {
          name: step ? "Allow preview" : "Continue with Agent",
        })
        .click();
  }
});
