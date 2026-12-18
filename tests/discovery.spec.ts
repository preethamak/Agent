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
