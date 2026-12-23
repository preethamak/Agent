import { test, expect } from "@playwright/test";
import { origin, paths } from "../apps/web/app/discovery";

test("Search metadata respects the configured public boundary", async ({
  page,
  request,
}) => {
  const policy = await request.get("/robots.txt");
  expect(policy.status()).toBe(200);
  const index = await request.get("/sitemap.xml");
  expect(index.status()).toBe(origin ? 200 : 404);
  if (origin) {
    expect(await policy.text()).toContain(
      "Sitemap: " + origin + "/sitemap.xml",
    );
    expect(await index.text()).not.toContain("/console");
  } else expect(await policy.text()).toContain("Disallow: /");
  const descriptions = new Set<string>();
  for (const path of [...paths, "/console"]) {
    const response = await page.goto(path + "?ref=preview");
    expect(response?.status()).toBe(200);
    const canonical = page.locator('link[rel="canonical"]');
    const robots = page.locator('meta[name="robots"]');
    const desc = await page
      .locator('meta[name="description"]')
      .getAttribute("content");
    expect(desc).toBeTruthy();
    descriptions.add(desc!);
    if (!origin || path === "/console") {
      await expect(canonical).toHaveCount(0);
      await expect(robots).toHaveAttribute("content", /noindex/);
    } else {
      await expect(robots).toHaveAttribute("content", /^index/);
      await expect(canonical).toHaveAttribute("href", origin + path);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
        "content",
        origin + path,
      );
    }
  }
  expect(descriptions.size).toBe(paths.length + 1);
});

test("Agent documentation index serves public, reachable guides without reflecting request data", async ({
  request,
  page,
}) => {
  const response = await request.get("/llms.txt?private=ignore-me");
  expect(response.status()).toBe(200);
  const index = await response.text();
  expect(index).not.toContain("ignore-me");
  expect(index).not.toMatch(/\/console|\/websites|\/api\//);
  for (const path of ["website", "runtime", "trial"]) {
    const route = "/get-started.md?path=" + path;
    expect(index).toContain(route);
    expect((await request.get(route)).status()).toBe(200);
  }
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/security");
  await expect(
    page.getByRole("heading", { name: "Who can sign in?" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("The download panel serves the four beta archives at the advertised checksums", async ({
  page,
  request,
}) => {
  await page.goto("/docs");
  const panel = page.locator("#next-installer");
  test.skip(
    (await panel.count()) === 0,
    "Only the Next production build ships downloads",
  );
  const { createHash } = await import("node:crypto");
  const manifest = await request.get("/downloads/SHA256SUMS.txt");
  expect(manifest.ok()).toBeTruthy();
  const lines = (await manifest.text()).trim().split("\n");
  expect(lines).toHaveLength(4);
  for (const row of lines) {
    const [hash, file] = row.split("  ");
    expect(file).toMatch(
      /^(create-agent-auth-0\.3\.0|agent-mcp-0\.2\.0|agent-(react|identity)-0\.1\.0)\.tgz$/,
    );
    const path = "/downloads/" + file;
    await expect(page.locator('a[href="' + path + '"]')).toBeVisible();
    const response = await request.get(path);
    expect(response.ok()).toBeTruthy();
    expect(
      createHash("sha256")
        .update(await response.body())
        .digest("hex"),
    ).toBe(hash);
  }
});

test("Public status distinguishes disabled issuer checks on a small screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/security");
  await page.getByRole("link", { name: "Service status", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Service status" }),
  ).toBeVisible();
  await expect(
    page.getByText("Issuer checks are off for this deployment."),
  ).toBeVisible();
  await expect(page.getByText("Unchecked", { exact: true })).toHaveCount(3);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
