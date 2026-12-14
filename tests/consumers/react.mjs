// Run against the actual installed package and its stylesheet, without site CSS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";
import { installPackage } from "../installed-sdk.mjs";

test("Both packaged React themes work without hydration or application styles", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "react-consumer-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const cwd = join(root, "app");
  await installPackage(cwd, true);
  await writeFile(
    join(cwd, "render.mjs"),
    [
      'import { readFile } from "node:fs/promises";',
      'import { createElement } from "react";',
      'import { renderToStaticMarkup } from "react-dom/server";',
      'import { ContinueWithAgent } from "@agent/react";',
      'const css=await readFile(new URL(import.meta.resolve("@agent/react/button.css")),"utf8");',
      'const html=["dark","light"].map(theme=>renderToStaticMarkup(createElement(ContinueWithAgent,{theme, className:"login",href:"https://ignored.example"})));',
      "console.log(JSON.stringify({css,html}));",
    ].join("\n"),
  );
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["render.mjs"],
    { cwd },
  );
  const { css, html } = JSON.parse(stdout);
  const browser = await chromium.launch({ channel: "chromium" });
  t.after(() => browser.close());
  for (const [index, color] of [
    "rgb(21, 22, 26)",
    "rgb(255, 255, 255)",
  ].entries()) {
    const page = await browser.newPage({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 480 },
    });
    await page.setContent(
      "<!doctype html><style>" + css + "</style>" + html[index],
    );
    const link = page.getByRole("link", {
      name: "Continue with Agent",
      exact: true,
    });
    assert.equal(await link.count(), 1);
    assert.equal(await link.getAttribute("href"), "/auth/agent/start");
    assert.equal(await page.locator("script").count(), 0);
    await page.keyboard.press("Tab");
    const style = await link.evaluate((el) => {
      const value = getComputedStyle(el);
      return {
        bg: value.backgroundColor,
        ring: value.outlineStyle,
        focus: el === document.activeElement,
        height: el.clientHeight,
        fits: document.documentElement.scrollWidth <= innerWidth,
      };
    });
    assert.equal(style.bg, color);
    assert.ok(style.focus && style.fits && style.height >= 44);
    assert.equal(style.ring, "solid");
    await page.close();
  }
});
