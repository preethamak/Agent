import { test, expect } from "@playwright/test";
test("Social entry follows runtime configuration and keeps passkey fallback", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/console?setup=website");
  await expect(
    page.getByRole("button", { name: "Sign in with passkey" }),
  ).toBeVisible();
  for (const provider of ["Google", "GitHub"]) {
    const slug = provider.toLowerCase();
    const start = "/console/auth/" + slug + "/start?setup=website";
    const link = page.getByRole("link", { name: "Continue with " + provider });
    const enabled =
      process.env.AGENT_SOCIAL_LOGIN === "1" &&
      process.env["AGENT_" + slug.toUpperCase() + "_CLIENT_ID"] ===
        "local-fixture";
    const result = await request.get(start, {
      headers: { "Sec-Fetch-Site": "same-origin" },
      maxRedirects: 0,
    });
    if (!enabled) {
      await expect(link).toHaveCount(0);
      expect(result.status()).toBe(404);
      continue;
    }
    await expect(link).toHaveAttribute("href", start);
    expect(result.status()).toBe(303);
    const target = new URL(result.headers().location);
    expect(target.hostname).toBe(
      slug === "google" ? "accounts.google.com" : "github.com",
    );
    expect(target.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3210/console/auth/" + slug + "/callback",
    );
    expect(result.headers()["set-cookie"]).toContain("HttpOnly");
    const callback = "/console/auth/" + slug + "/callback";
    await page.goto(callback + "?error=access_denied");
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "This sign-in expired",
    );
    const restart = () =>
      page.request.get(start, {
        headers: { "Sec-Fetch-Site": "same-origin" },
        maxRedirects: 0,
      });
    await restart();
    await page.goto(callback + "?error=access_denied");
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Sign-in cancelled",
    );
    await expect(link).toHaveAttribute("href", start);
    await restart();
    await page.goto(callback + "?state=wrong&code=fixture");
    await expect(link).toHaveAttribute("href", start);
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Provider sign-in could not be completed",
    );
    await page.goto("/console?setup=website");
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
