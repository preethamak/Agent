import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { markdown, paths, tracks } from "../apps/web/app/onboarding";

const verifyLayout = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    report.violations.map((v) => [
      v.id,
      v.nodes.map((n) => [n.target, n.failureSummary]),
    ]),
  ).toEqual([]);
};

test("Markdown can be fetched without cookies and matches every SDK and client selection", async ({
  request,
}) => {
  const all = await request.get("/get-started.md");
  expect(all.status()).toBe(200);
  expect(all.headers()["content-type"]).toMatch(/^text\/markdown/);
  expect(all.headers()["x-robots-tag"]).toContain("noindex");
  expect(all.headers()["set-cookie"]).toBeUndefined();
  expect(await all.text()).toBe(markdown());
  for (const path of paths) {
    for (const target of [
      undefined,
      ...tracks[path].options.map((o) => o.id),
    ]) {
      const result = await request.get(
        "/get-started.md?path=" + path + (target ? "&target=" + target : ""),
      );
      expect(result.status()).toBe(200);
      expect(await result.text()).toBe(markdown(path, target));
    }
  }
  for (const query of [
    "path=website&target=codex",
    "path=runtime&path=trial",
    "target=node",
    "path=trial&target=java",
    "team=unexpected-value",
    "path=constructor",
  ]) {
    const result = await request.get("/get-started.md?" + query);
    expect(result.status()).toBe(400);
    expect(await result.text()).not.toContain("unexpected-value");
  }
});
for (const width of [320, 1280])
  test(
    "Setup paths, clipboard and accessible commands at " + width + "px",
    async ({ page, context }) => {
      await page.setViewportSize({ width, height: 880 });
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto("/");
      await page
        .getByRole("link", { name: "Get started", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Get started", level: 1 }),
      ).toBeVisible();
      await page
        .getByRole("link", { name: "Python", exact: true })
        .press("Enter");
      await expect(page.locator("article h4")).toHaveText(["Python"]);
      await verifyLayout(page);
      await page
        .getByRole("button", { name: "Copy commands for Python" })
        .click();
      expect(
        await page.evaluate(() => navigator.clipboard.readText()),
      ).toContain("pip install");
      await page.getByRole("link", { name: "Connect my agent" }).click();
      await page
        .getByRole("link", { name: "Claude Code", exact: true })
        .click();
      await expect(page.locator("article h4")).toHaveText(["Claude Code"]);
      await page.getByRole("button", { name: "Copy full guide" }).click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        markdown("runtime", "claude"),
      );
      await page.getByRole("button", { name: "Copy prompt" }).click();
      const prompt = await page.evaluate(() => navigator.clipboard.readText());
      expect(prompt).toContain("onboarding -- runtime claude");
      expect(prompt).not.toContain("/workspaces/Agent");
      if (process.env.AGENT_TEST_HTTPS !== "1")
        expect(prompt).toContain("/get-started.md?path=runtime&target=claude");
      await expect(
        page.getByRole("link", { name: "Markdown", exact: true }),
      ).toHaveAttribute("href", "/get-started.md?path=runtime&target=claude");
      const host = page.getByLabel("Website hostname");
      const copyRequest = page.getByRole("button", {
        name: "Copy sign-in request",
      });
      await host.fill("https://bad.example.org/?continue=private");
      await expect(copyRequest).toHaveCount(0);
      await host.fill("Partner.Example.ORG");
      await copyRequest.click();
      const requestText = await page.evaluate(() =>
        navigator.clipboard.readText(),
      );
      expect(requestText).toContain(
        "Go to partner.example.org and sign in using your existing agent identity",
      );
      expect(requestText).not.toContain("private");
      await verifyLayout(page);
      await page.getByRole("link", { name: "Try it locally" }).click();
      await expect(page.locator("article h2")).toHaveText("Run a local trial");
      await expect(page.locator("article")).toContainText("margin:visit");
      await expect(page.locator("article")).not.toContainText("python:pair");
      await verifyLayout(page);
    },
  );
test("A blocked clipboard leaves a selectable full guide and private URL parameters stay out of the prompt", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined }),
  );
  await page.goto("/get-started?path=runtime&target=codex&ref=private-marker");
  await page.getByRole("button", { name: "Copy full guide" }).click();
  await expect(page.getByLabel("Setup guide to copy")).toHaveValue(
    markdown("runtime", "codex"),
  );
  await expect(page.locator(".handoff p")).not.toContainText("private-marker");
  await page.goto("/get-started?path=trial&target=unexpected-value");
  await expect(page.locator(".invalid")).toBeVisible();
  await expect(page.locator(".handoff, .snippet")).toHaveCount(0);
  await page.getByRole("link", { name: "Try it locally" }).click();
  await expect(page.locator("article h2")).toHaveText("Run a local trial");
  await expect(page.locator(".onboarding")).not.toContainText(
    "unexpected-value",
  );
});
test("Instructions and Markdown links work without client JavaScript", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL,
  });
  try {
    const page = await context.newPage();
    await page.goto("/get-started?path=website&target=java");
    await expect(page.locator("article h4")).toHaveText(["Java"]);
    await expect(page.locator("article")).toContainText(
      "dev.agent:agent-identity",
    );
    await expect(page.locator(".handoff a")).toHaveAttribute(
      "href",
      "/get-started.md?path=website&target=java",
    );
  } finally {
    await context.close();
  }
});
