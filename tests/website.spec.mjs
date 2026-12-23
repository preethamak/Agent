import { test, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Registry } from "@agent/registry";
import { SiteStore } from "@agent/registry/sites";
import { createOperator } from "./operator-helper.ts";
import { approveReader, pairForWebsite } from "./pair-website.mjs";
import { serveExample } from "../scripts/serve-example.mjs";
import AxeBuilder from "@axe-core/playwright";

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { restartExample } from "./restart-example.mjs";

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
    await expect(revisions).toHaveText("Saved revisions: " + (expected + 1));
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
  ).toHaveAttribute("href", "/console?setup=website");
});
test("Website pairing stays scoped and refresh follows suspension and revocation", async ({
  page,
}) => {
  test.setTimeout(90000);
  const db = new Registry(resolve(".local/registry/socket"), "agent_test");
  const directory = await mkdtemp(join(tmpdir(), "access-test-"));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });
  const access = page.getByRole("region", { name: "Runtime access" });
  const dialog = page.getByRole("dialog");
  async function register(name, host) {
    await page.getByLabel("Application name").fill(name);
    await page
      .getByLabel("Callback URL")
      .fill("http://" + host + ":4395/auth/agent/callback");
    await button("Register application").click();
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    return page
      .locator(".ws-line")
      .filter({ has: button("Copy client ID") })
      .locator("code")
      .innerText();
  }
  let id;
  try {
    await createOperator(page);
    await page.goto("/websites");
    id = await register("River", "127.0.0.72");
    const view = page.getByText("Monthly usage", { exact: true });
    const file = page.getByLabel("Website usage report");
    const loaded = page.getByText("Imported totals · 2026-12 UTC");
    const upload = (client) =>
      file.setInputFiles({
        name: "usage.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify({
            format: "agent-usage-v1",
            client,
            month: "2026-12",
            active: 3,
            writes: 120,
            blocked: 7,
          }),
        ),
      });
    await view.click();
    await upload("different-registration");
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Check the client ID",
    );
    await upload(id);
    await expect(loaded).toBeVisible();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    await page.getByLabel("Price per write (paise)").fill("5");
    await expect(page.getByText("Estimated cost · INR 6.00")).toBeVisible();
    await page.getByLabel("Currency").selectOption("USD");
    await expect(page.getByLabel("Price per write (cents)")).toHaveValue("");
    await page.getByLabel("Price per write (cents)").fill("11");
    await expect(page.getByText("Estimated cost · USD 13.20")).toBeVisible();
    await page.setViewportSize({ width: 360, height: 780 });
    await checkLayout(page);
    await page.setViewportSize({ width: 1280, height: 850 });
    await button("Clear report").click();
    await expect(loaded).toHaveCount(0);
    await upload(id);
    await expect(loaded).toBeVisible();
    const checklist = page.getByRole("region", {
      name: "Integration checklist",
    });
    await expect(checklist).toContainText("Not paired");
    await checklist.getByText("Set up with a coding agent").click();
    await expect(checklist.locator("code")).toContainText(
      "AGENT_CLIENT_ID=" + id,
    );
    await expect(checklist.locator("code")).toContainText(
      "AGENT_CALLBACK=http://127.0.0.72:4395/auth/agent/callback",
    );
    await expect(checklist.locator("code")).not.toContainText("PRIVATE KEY");
    await checklist.getByText("Set up with a coding agent").click();
    await button("Register website").click();
    const other = await register("Harbor", "127.0.0.73");
    await expect(loaded).toHaveCount(0);
    await checklist.getByText("Set up with a coding agent").click();
    await expect(checklist.locator("code")).toContainText(
      "AGENT_CLIENT_ID=" + other,
    );
    await expect(checklist.locator("code")).not.toContainText(id);
    await page.goto("/websites?client=" + id);
    await expect(access).toContainText("No runtimes paired");
    await page.setViewportSize({ width: 360, height: 800 });
    await link("Pair a runtime").click();
    await expect(
      page.getByRole("heading", { name: "Choose an agent" }),
    ).toBeVisible();
    await checkLayout(page);
    await button("Create agent").click();
    await page.getByLabel("Agent name").fill("Reader");
    await dialog.getByRole("button", { name: "Create agent" }).click();
    await button("Pair runtime for Reader").click();
    await expect(dialog.getByText("127.0.0.72")).toBeVisible();
    await expect(dialog.getByRole("checkbox")).toHaveCount(0);
    await expect(dialog).not.toContainText("Harbor");
    await page.getByLabel("Runtime name").fill("Travel laptop");
    await button("Create pairing request").click();
    await expect(
      dialog.getByText("Allowed sites · River (127.0.0.72)"),
    ).toBeVisible();
    await button("Close runtime settings").click();
    await page.goto("/console?pair=" + other);
    await button("Pair runtime for Reader").click();
    await expect(dialog).toContainText("Another request is open");
    await expect(
      dialog.getByRole("button", { name: "Cancel request" }),
    ).toHaveCount(0);
    await page.goto("/console?pair=" + id);
    await button("Pair runtime for Reader").click();
    const { installation } = await approveReader(page, directory);
    expect(await db.installation(installation, id)).toBeTruthy();
    expect(await db.installation(installation, other)).toBeNull();
    await link("Back to website").click();
    await expect(page.getByRole("heading", { name: "River" })).toBeVisible();
    await expect(access).toContainText("Travel laptop");
    await expect(access.locator("dd")).toHaveText(["1", "1"]);
    await expect(access).toContainText("Approved");
    await checkLayout(page);
    await page.setViewportSize({ width: 1280, height: 850 });
    await checkLayout(page);
    const manage = await link("Manage Reader runtimes").getAttribute("href");
    const owner = await page.context().newPage();
    await owner.goto(manage);
    await expect(owner.locator("tr:target")).toContainText("Reader");
    await owner.getByRole("button", { name: "Suspend Reader" }).click();
    await owner.getByRole("button", { name: "Suspend agent" }).click();
    await expect(
      owner.getByRole("button", { name: "Resume Reader" }),
    ).toBeVisible();
    await button("Refresh website access").click();
    await expect(access).toContainText("Suspended");
    await owner.getByRole("button", { name: "1 runtime for Reader" }).click();
    await owner.getByRole("button", { name: "Revoke Travel laptop" }).click();
    await owner.getByRole("button", { name: "Confirm revocation" }).click();
    await expect(owner.getByText("Runtime revoked.")).toBeVisible();
    await owner.goto("/console/activity");
    await expect(owner.locator("dd")).toHaveText(["0", "1", "0"]);
    await expect(
      owner.getByRole("listitem").locator("span:first-child"),
    ).toHaveText([
      "Runtime revoked",
      "Agent suspended",
      "Runtime approved",
      "Pairing requested",
      "Agent created",
    ]);
    await expect(owner.getByRole("main")).not.toContainText(installation);
    await owner.close();
    await button("Refresh website access").click();
    await expect(access).toContainText("No runtimes paired");
    await button("Disable website").click();
    await button("Confirm disable").click();
    await expect(access).toHaveCount(0);
    await page.goto("/console?pair=" + id);
    await expect(page).toHaveURL(/\/websites$/);
    await page.goto("/console?pair=" + other + "&pair=" + id);
    await expect(page).toHaveURL(/\/websites$/);
  } finally {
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
    const { runtime, installation } = await pairForWebsite(
      page,
      directory,
      /Fieldnotes · 127/,
    );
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
    site = await restartExample("scripts/site-demo.mjs", id, directory);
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
