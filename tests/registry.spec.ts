import { createOperator } from "./operator-helper";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function create(page: Page, name: string) {
  await page
    .getByRole("button", { name: /^(Create agent|New agent)$/ })
    .click();
  await expect(page.getByLabel("Agent name")).toBeFocused();
  await page.getByLabel("Agent name").fill(name);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create agent" })
    .click();
}

async function accessible(page: Page) {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
}

for (const width of [360, 768, 1440]) {
  test("Registry lifecycle at " + width + "px", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.name));
    await page.setViewportSize({ width, height: 850 });
    await createOperator(page);
    await expect(page.getByText("Create your first agent")).toBeVisible();
    await create(page, "Research assistant");
    const row = page.getByRole("row", { name: /Research assistant/ });
    await expect(row).toBeVisible();
    const id = await row.locator(".identifier").getAttribute("title");
    expect(id).toBeTruthy();
    await page.reload();
    await page
      .getByRole("button", { name: "Rename Research assistant" })
      .click();
    await page.getByLabel("Agent name").fill("Atlas");
    await page
      .getByRole("button", { name: "Rename agent", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Copy ID for Atlas" }),
    ).toHaveAttribute("title", id!);
    await page.getByRole("button", { name: "Suspend Atlas" }).click();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("cell", { name: "Active", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Suspend Atlas" }).click();
    await page
      .getByRole("button", { name: "Suspend agent", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Resume Atlas" })
      .waitFor({ timeout: 5000 });
    await page.reload();
    await expect(
      page.getByRole("cell", { name: "Suspended", exact: true }),
    ).toBeVisible();
    await page.getByLabel("Filter by status").selectOption("active");
    await expect(page.getByText("No matching agents")).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.getByRole("button", { name: "Resume Atlas" }).click();
    await page
      .getByRole("button", { name: "Resume agent", exact: true })
      .click();
    await expect(
      page.getByRole("cell", { name: "Active", exact: true }),
    ).toBeVisible();
    await page.getByRole("searchbox").fill("no such agent");
    await expect(page.getByText("No matching agents")).toBeVisible();
    await page.getByRole("searchbox").clear();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
}
test("A different browser has its own workspace", async ({ page, browser }) => {
  await createOperator(page);
  await create(page, "Only here");
  await expect(
    page.getByRole("button", { name: "Rename Only here" }),
  ).toBeVisible();
  const other = await browser.newPage();
  try {
    await createOperator(other);
    await expect(other.getByText("Create your first agent")).toBeVisible();
  } finally {
    await other.close();
  }
});
test("Duplicate names and stale forms show actionable errors", async ({
  page,
  context,
}) => {
  await createOperator(page);
  await create(page, "Atlas");
  await expect(page.getByRole("table")).toBeVisible();
  await create(page, "atlas");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "already in use",
  );
  await page.keyboard.press("Escape");
  const second = await context.newPage();
  await second.goto("/console");
  await second.getByRole("button", { name: "Rename Atlas" }).click();
  await page.getByRole("button", { name: "Suspend Atlas" }).click();
  await page
    .getByRole("button", { name: "Suspend agent", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Resume Atlas" }),
  ).toBeVisible();
  await second.getByLabel("Agent name").fill("Older name");
  await second
    .getByRole("button", { name: "Rename agent", exact: true })
    .click();
  await expect(second.getByRole("dialog").getByRole("alert")).toContainText(
    "Refresh",
  );
  await second.reload();
  await expect(
    second.getByRole("button", { name: "Resume Atlas" }),
  ).toBeVisible();
});
test("Accessible empty, modal and populated views", async ({ page }) => {
  await createOperator(page);
  await accessible(page);
  await page.getByRole("button", { name: "Create agent" }).click();
  await accessible(page);
  await page.getByLabel("Agent name").fill("Atlas");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table")).toBeVisible();
  await accessible(page);
});

if (
  process.env.CODESPACES === "true" ||
  process.env.AGENT_TEST_WORKER === "1"
) {
  const worker = process.env.AGENT_TEST_WORKER === "1";
  test(
    worker
      ? "Worker rejects Codespaces origin rewriting"
      : "Codespaces forwarding preserves an agent creation across reload",
    async ({ page }) => {
      await createOperator(page);
      // Model a same-origin browser POST as received by Next behind Codespaces.
      let forwarded = false;
      await page.route("http://localhost:3210/console", async (route) => {
        const request = route.request();
        if (request.method() !== "POST") return route.continue();
        forwarded = true;
        const response = await route.fetch({
          headers: {
            ...(await request.allHeaders()),
            origin: "http://localhost:3000",
            "x-forwarded-host": "registry-preview-3000.app.github.dev",
            "sec-fetch-site": "same-origin",
          },
        });
        await route.fulfill({ response });
      });
      if (worker) {
        await page
          .getByRole("button", { name: "Create agent", exact: true })
          .click();
        await page.getByLabel("Agent name").fill("Relay");
        const posted = page.waitForResponse(
          (r) =>
            r.request().method() === "POST" && r.url().endsWith("/console"),
        );
        await page.keyboard.press("Enter");
        await posted;
        expect(forwarded).toBe(true);
        await page.reload();
        await expect(
          page.getByRole("button", { name: "Rename Relay" }),
        ).toHaveCount(0);
        return;
      }
      await create(page, "Relay");
      await expect(
        page.getByRole("button", { name: "Rename Relay" }),
      ).toBeVisible();
      expect(forwarded).toBe(true);
      await page.reload();
      await expect(
        page.getByRole("button", { name: "Rename Relay" }),
      ).toBeVisible();
    },
  );
}
