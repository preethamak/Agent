import { test, expect } from "@playwright/test";
import { addTestPasskey } from "./operator-helper.ts";
import { approveReader } from "./pair-website.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function assertWorkspaceAccess(page, origin, expected) {
  const response = await page.request.get(origin + "/auth/agent/workspace", {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(expected);
}

test("new owner can connect an independent agent from Abscissa without an invitation", async ({
  page,
  browser,
}) => {
  test.skip(
    process.env.AGENT_ABSCISSA_SIGNUP_TEST !== "1",
    "Explicit live beta opt-in only",
  );
  const consoleOrigin = "https://agent-wine-ten-57.vercel.app";
  const issuer = "https://agent-issuer.vercel.app";
  const host = "abscissa.dev";
  const origin = "https://" + host;
  expect(process.env.AGENT_PILOT_ORIGIN).toBe(consoleOrigin);
  expect(process.env.AGENT_PILOT_ISSUER).toBe(issuer);
  test.setTimeout(180000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 375, height: 820 });
  await page.goto(origin + "/account");
  await page
    .getByRole("link", { name: "Continue with Agent", exact: true })
    .click();
  expect(new URL(page.url()).origin).toBe(issuer);
  const setup = page.getByRole("link", { name: "Set up your agent" });
  await expect(setup).toHaveAttribute(
    "href",
    consoleOrigin + "/console?visit=" + host,
  );
  await setup.click();
  await expect(page).toHaveURL(consoleOrigin + "/console?visit=" + host);
  console.log("HANDOFF_OK");
  await addTestPasskey(page);
  await button("Create a free account").click();
  await expect(page.getByLabel("Private beta invitation")).toHaveCount(0);
  await expect(
    page.getByText(/Beta accounts and agent identities are temporary/),
  ).toBeVisible();
  await page.getByLabel("Display name").fill("Synthetic signup rehearsal");
  await button("Create passkey").click();
  await expect(
    page.getByRole("heading", { name: "Choose an agent" }),
  ).toBeVisible({ timeout: 25000 });
  await expect(page.getByText(/Review the verified host above/)).toBeVisible();
  await expect(page.locator(".pair-context")).toContainText(host);
  await expect(
    page.getByRole("heading", { name: "Create your first agent" }),
  ).toBeVisible();
  console.log("FRESH_SIGNUP_OK");
  await button("Create agent").click();
  await page.getByLabel("Agent name").fill("Visitor");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create agent" })
    .click();
  await button("Pair runtime for Visitor").click();
  await page.getByLabel("Runtime name").fill("Disposable QA");
  await button("Create pairing request").click();
  await expect(page.locator('code[aria-label="request ID"]')).toBeVisible({
    timeout: 15000,
  });
  const directory = await mkdtemp(join(tmpdir(), "agent-signup-"));
  try {
    const guest = await approveReader(page, directory);
    console.log("OWNER_APPROVED");
    async function visit(width, denied = false) {
      const ctx = await browser.newContext({
        viewport: { width, height: 840 },
      });
      try {
        const tab = await ctx.newPage();
        await tab.goto(origin + "/");
        const state = await guest.runtime.signIn(tab, host);
        if (denied) {
          expect(state).toBe("denied");
          return;
        }
        expect(state).toBe("signed_in");
        await expect(tab).toHaveURL(origin + "/workspace");
        const ws = tab.locator('[data-agent-session="active"]');
        const count = ws.getByRole("status");
        const personal = await ctx.request.get(origin + "/api/auth/session");
        expect(personal.ok()).toBe(true);
        expect(Boolean((await personal.json()).user)).toBe(false);
        await expect(count).toHaveText(width === 1280 ? "0 saved" : "1 saved");
        if (width === 1280) {
          await ws.getByRole("button", { name: /^Save .*Nx Console/i }).click();
          await expect(count).toHaveText("1 saved");
        } else {
          await ws
            .getByRole("button", { name: /^Remove .*Nx Console/i })
            .click();
          await expect(count).toHaveText("0 saved");
        }
        await assertWorkspaceAccess(tab, origin, 200);
        await ws.getByRole("button", { name: "Sign out", exact: true }).click();
        await expect(tab).toHaveURL(origin + "/");
        await assertWorkspaceAccess(tab, origin, 401);
        console.log("VISIT_OK", width);
      } finally {
        await ctx.close();
      }
    }
    try {
      await visit(1280);
      await visit(375);
    } finally {
      await page.goto(consoleOrigin + "/console");
      await button("1 runtime for Visitor").click();
      await button("Revoke Disposable QA").click();
      await button("Confirm revocation").click();
      await expect(
        page.getByText("Runtime revoked.", { exact: true }),
      ).toBeVisible();
    }
    await visit(1280, true);
    console.log("REVOCATION_OK");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("Browser-only Abscissa signup and returning sign-in", async ({ page }) => {
  test.skip(
    process.env.AGENT_BROWSER_LIVE !== "1",
    "Opt in to create a disposable hosted account",
  );
  const delayed = process.env.AGENT_SLOW_APPROVAL === "1";
  test.setTimeout(delayed ? 540000 : 160000);
  const origin = "https://abscissa.dev";
  const consoleOrigin = "https://agent-wine-ten-57.vercel.app";
  const btn = (p, name) => p.getByRole("button", { name, exact: true });
  let approved = false;
  try {
    for (const first of [true, false]) {
      await page.goto(origin + "/account");
      await page
        .getByRole("link", { name: "Continue with Agent", exact: true })
        .click();
      await expect(page).toHaveURL(
        /^https:\/\/agent-issuer\.vercel\.app\/confirm\//,
      );
      const popup = page.waitForEvent("popup");
      await btn(page, "Continue in this browser").click();
      const panel = await popup;
      await expect(panel).toHaveURL(
        consoleOrigin + "/console?visit=abscissa.dev",
      );
      if (first) {
        if (delayed) {
          console.log("BROWSER_DELAY_STARTED");
          await new Promise((resolve) => setTimeout(resolve, 305000));
          console.log("BROWSER_DELAY_FINISHED");
        }
        await addTestPasskey(panel);
        await btn(panel, "Create a free account").click();
        await panel.getByLabel("Display name").fill("Browser QA");
        await btn(panel, "Create passkey").click();
      }
      await expect(
        panel.getByRole("heading", { name: "Sign in to abscissa.dev" }),
      ).toBeVisible({ timeout: 25000 });
      await btn(panel, "Approve and continue").click();
      approved = true;
      await expect(page).toHaveURL(origin + "/workspace", { timeout: 25000 });
      const ws = page.locator('[data-agent-session="active"]');
      const personal = await page.request.get(origin + "/api/auth/session", {
        maxRedirects: 0,
      });
      expect(personal.ok()).toBe(true);
      expect(Boolean((await personal.json()).user)).toBe(false);
      const count = ws.getByRole("status");
      await expect(count).toHaveText(first ? "0 saved" : "1 saved");
      await ws
        .getByRole("button", {
          name: first ? /^Save .*Nx Console/i : /^Remove .*Nx Console/i,
        })
        .click();
      await expect(count).toHaveText(first ? "1 saved" : "0 saved");
      await assertWorkspaceAccess(page, origin, 200);
      await btn(ws, "Sign out").click();
      await expect(page).toHaveURL(origin + "/");
      await assertWorkspaceAccess(page, origin, 401);
      console.log(first ? "BROWSER_SAVED" : "BROWSER_RETURNED");
    }
  } finally {
    if (approved) {
      await page.goto(consoleOrigin + "/console");
      await btn(page, "1 runtime for My agent").click();
      await btn(page, "Revoke Browser sign-in").click();
      await btn(page, "Confirm revocation").click();
      await expect(
        page.getByText("Runtime revoked.", { exact: true }),
      ).toBeVisible();
    }
  }
});
