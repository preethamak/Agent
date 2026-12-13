import { test, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Registry } from "@agent/registry";
import { SiteStore } from "@agent/registry/sites";
import { createOperator } from "./operator-helper.ts";
import { openRuntime, pairRuntime } from "../packages/runtime/local.mjs";
import { serveExample } from "../scripts/serve-example.mjs";
import AxeBuilder from "@axe-core/playwright";

import { execFile, fork } from "node:child_process";
import { promisify } from "node:util";
import { once } from "node:events";

async function restartExample(id, directory) {
  const child = fork("scripts/site-demo.mjs", [id], {
    env: { ...process.env, AGENT_TEST_DB: "1", AGENT_TEST_HOME: directory },
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const done = once(child, "exit");
    child.kill("SIGTERM");
    await done;
  };
  try {
    const [result] = await once(child, "message", {
      signal: AbortSignal.timeout(10000),
    });
    if (!result.ready) throw new Error("Journal startup failed");
    return { origin: result.origin, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

async function checkLayout(page) {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

async function pairForWebsite(page, directory) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Create agent").click();
  await page.getByLabel("Agent name").fill("Lark");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create agent" }).click();
  await button("Pair runtime for Lark").click();
  await page.getByLabel("Runtime name").fill("Notebook");
  await page.getByLabel(/Fieldnotes · 127/).check();
  await button("Create pairing request").click();
  const request = await dialog
    .locator('code[aria-label="request ID"]')
    .innerText();
  const paired = await pairRuntime(request, { test: true, directory });
  await button("Check for proof").click();
  await expect(page.getByTestId("key-fingerprint")).toHaveText(
    paired.fingerprint,
  );
  await page.getByLabel("The fingerprints match").check();
  await button("Approve runtime").click();
  await expect(page.getByText("Runtime paired.")).toBeVisible();
  await button("Close runtime settings").click();
  return {
    runtime: await openRuntime(paired.installation, directory),
    installation: paired.installation,
  };
}

async function visit(browser, site, runtime, id, expected) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(site.origin);
    const result = await runtime.signIn(page, id);
    if (expected === "pending") {
      expect(result).toBe("pending");
      await expect(
        page.getByRole("heading", { name: "Invitation required" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Save revision" }),
      ).toHaveCount(0);
      return;
    }
    if (expected === "unavailable") {
      expect(result).toBe("unavailable");
      await expect(
        page.getByRole("link", { name: "Continue with Agent" }),
      ).toBeVisible();
      return;
    }
    expect(result).toBe("signed_in");
    const revisions = page.locator('[data-agent-session="active"]');
    await expect(revisions).toHaveText("Saved revisions: " + expected);
    await page.getByRole("button", { name: "Save revision" }).click();
    await page.reload();
    await expect(revisions).toHaveText("Saved revisions: " + (expected + 1));
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(
      page.getByRole("link", { name: "Continue with Agent" }),
    ).toBeVisible();
    const afterLogout = await page.goto(site.origin + "/workspace");
    expect(afterLogout.status()).toBe(403);
  } finally {
    await context.close();
  }
}

test("Anonymous visitors can preview but must sign in to register", async ({
  page,
}) => {
  await page.goto("/websites");
  await expect(
    page.getByRole("heading", { name: "Sign in to Agent" }),
  ).toBeVisible();
  await page.goto("/integrate");
  await expect(
    page.getByRole("link", { name: "Sign in to register a website" }),
  ).toHaveAttribute("href", "/");
});
test("Register, approve membership, recover the journal after restart and disable the website", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const db = new Registry(resolve(".local/registry/socket"), "agent_test");
  const directory = await mkdtemp(join(tmpdir(), "journal-test-"));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const callback = "http://127.0.0.95:4395/oidc/agent-return";
  let site, id;
  try {
    await page.setViewportSize({ width: 360, height: 800 });
    await createOperator(page);
    await page.getByRole("link", { name: /Manage websites/ }).click();
    await expect(
      page.getByRole("heading", { name: "Websites", exact: true }),
    ).toBeVisible();
    await checkLayout(page);
    await page.getByLabel("Application name").fill("Fieldnotes");
    await page
      .getByLabel("Callback URL")
      .fill("https://fieldnotes.example/callback");
    await button("Register application").click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "local HTTP",
    );
    await expect(page.getByLabel("Callback URL")).toBeFocused();
    await page.getByLabel("Callback URL").fill(callback);
    await page.getByLabel("Callback URL").press("Enter");
    const row = page
      .locator(".ws-line")
      .filter({ has: button("Copy client ID") });
    id = await row.locator("code").innerText({ timeout: 6000 });
    expect((await new SiteStore(db).active(id))?.callback).toBe(callback);
    await checkLayout(page);
    await page.reload();
    await expect(page.getByText(callback, { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 850 });
    await checkLayout(page);
    await page.getByRole("link", { name: "Open integration studio" }).click();
    await expect(page.getByLabel("Application name")).toHaveValue("Fieldnotes");
    await expect(page.getByLabel("Website origin")).not.toBeEditable();
    await button("Settings").click();
    const config = JSON.parse(await page.locator("pre").innerText());
    expect(config).toMatchObject({
      client_id: id,
      redirect_uris: [callback],
      environment: "development",
      scope: "openid",
    });
    expect(config).not.toHaveProperty("client_secret");
    const { runtime, installation } = await pairForWebsite(page, directory);
    site = await serveExample(db, id, directory, true);
    await visit(browser, site, runtime, id, "pending");
    // Only the relying application can grant membership. The first visit
    // records one pending account in this test's isolated website database.
    const journal = new DatabaseSync(join(directory, id + ".sqlite"));
    try {
      expect(
        journal
          .prepare("UPDATE agent_accounts SET approved=1 WHERE approved=0")
          .run().changes,
      ).toBe(1);
    } finally {
      journal.close();
    }
    await visit(browser, site, runtime, id, 0);
    await site.stop();
    site = undefined;
    site = await restartExample(id, directory);
    await visit(browser, site, runtime, id, 1);
    const result = await promisify(execFile)(
      "npm",
      ["run", "--silent", "site:visit", "--", id, installation],
      {
        env: { ...process.env, AGENT_TEST_DB: "1", AGENT_TEST_HOME: directory },
        timeout: 20000,
      },
    );
    expect(result.stdout.trim()).toBe("Journal saved. Revisions 2 → 3");
    await visit(browser, site, runtime, id, 3);
    await page.goto("/websites");
    await button("Disable website").click();
    await button("Cancel").click();
    await button("Disable website").click();
    await button("Confirm disable").click();
    await expect(
      page.getByText(/Website disabled. New sign-ins/),
    ).toBeVisible();
    await visit(browser, site, runtime, id, "unavailable");
    await page.goto("/integrate?client=" + id);
    await expect(page).toHaveURL(/\/websites$/);
  } finally {
    await site?.stop();
    if (id)
      await db.transaction((sql) =>
        sql.query(
          "DELETE FROM workspaces WHERE id=(SELECT workspace_id FROM development_sites WHERE id=$1)",
          [id],
        ),
      );
    await db.close();
    await rm(directory, { recursive: true, force: true });
  }
});
