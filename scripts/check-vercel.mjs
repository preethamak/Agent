// Read-only rehearsal for a public Vercel preview with accounts disabled.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { guideOrigin, paths } from "../apps/web/app/discovery.ts";
import { markdown } from "../apps/web/app/onboarding.ts";

const url = process.argv[2];
const alias = url ? new URL(url).hostname : "pilot-example.vercel.app";
const guide = guideOrigin(alias);
if (
  !guide ||
  !alias.endsWith(".vercel.app") ||
  (url && url !== guide && url !== guide + "/")
)
  throw new Error(
    "Supply a bare HTTPS project alias or omit it to build locally.",
  );
const baseURL = url ? guide : "http://127.0.0.1:3291";
let server, browser;
try {
  if (!url) {
    const env = {
      ...process.env,
      CODESPACES: "false",
      VERCEL: "1",
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: alias,
      AGENT_VERCEL_CONSOLE: "0",
      NEXT_PUBLIC_AGENT_ORIGIN: "",
      OPERATOR_ORIGIN: "",
    };
    execFileSync("npm", ["run", "build"], { env, stdio: "inherit" });
    server = spawn(
      process.execPath,
      [
        "../../node_modules/next/dist/bin/next",
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        "3291",
      ],
      { env, cwd: "apps/web", stdio: "inherit" },
    );
    for (let i = 0; i < 80; i++) {
      if (server.exitCode !== null)
        throw new Error("Next.js exited before the rehearsal");
      try {
        const res = await fetch(baseURL + "/robots.txt", {
          redirect: "error",
          signal: AbortSignal.timeout(1500),
        });
        if (res.ok) break;
      } catch {}
      await pause(150);
    }
  }
  browser = await chromium.launch();
  const ctx = await browser.newContext({
    baseURL,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  async function read(path, status = 200) {
    const response = await ctx.request.get(path, { maxRedirects: 0 });
    assert.equal(response.status(), status, path);
    return response;
  }
  async function copy(query) {
    const ref = "/get-started.md?" + query;
    await click("Copy prompt");
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain("Fetch " + guide + ref + " and follow it.");
    const md = await read(ref);
    const options = new URLSearchParams(query);
    assert.match(md.headers()["content-type"], /^text\/markdown/);
    assert.equal(md.headers()["x-robots-tag"], "noindex");
    assert.equal(md.headers()["set-cookie"], undefined);
    assert.equal(
      await md.text(),
      markdown(options.get("path"), options.get("target") ?? undefined),
    );
  }
  for (const path of paths) {
    const response = await page.goto(path);
    assert.equal(response?.status(), 200, path);
    assert.equal(page.url(), baseURL + path);
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    console.log("Public page", path);
  }
  await page.goto("/playground");
  await click("Margin");
  await click("Continue with Agent");
  await click("Cancel");
  for (let i = 0; i < 2; i++) {
    await click("Continue with Agent");
    await click("Allow preview");
    if (!i) await click("Save book");
    await expect(
      page.getByText("Saved to your list", { exact: true }),
    ).toBeVisible();
    await click("Sign out");
  }
  console.log("Playground simulation passed");
  await page.goto("/");
  await copy("path=website");
  await click("For my agent");
  await copy("path=runtime");
  await page.goto("/get-started?path=runtime&target=codex");
  await copy("path=runtime&target=codex");
  assert.equal(await (await read("/get-started.md")).text(), markdown());
  assert.match(
    await (await read("/robots.txt")).text(),
    /Allow: \/get-started\.md\nAllow: \/llms\.txt\nDisallow: \//,
  );
  await read("/sitemap.xml", 404);
  console.log("Clipboard, Markdown and search policy passed");
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    await page.goto("/console");
    await expect(
      page.getByRole("heading", { name: "Console preview" }),
    ).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Try the playground" }),
    ).toHaveAttribute("href", "/playground");
    await expect(
      page.getByRole("link", { name: "Open setup guide" }),
    ).toHaveAttribute("href", "/get-started");
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    assert.deepEqual(
      audit.violations.map((v) => v.id),
      [],
    );
  }
  const redirect = await read("/websites", 307);
  assert.equal(
    new URL(redirect.headers().location, baseURL).href,
    baseURL + "/console?setup=website",
  );
  const discovery = await read("/api/visitors?host=partner.example.org", 503);
  assert.match(discovery.headers()["cache-control"], /no-store/);
  assert.deepEqual(await discovery.json(), { status: "unavailable" });
  assert.deepEqual(errors, []);
  console.log("Console preview, accessibility and registry boundary passed");
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    const stopped = once(server, "exit");
    server.kill("SIGTERM");
    await stopped;
  }
}
