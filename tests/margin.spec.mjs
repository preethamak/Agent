import { randomUUID, randomBytes } from "node:crypto";
import { test, expect } from "@playwright/test";
import { once } from "node:events";
import AxeBuilder from "@axe-core/playwright";
import { addTestPasskey, createOperator } from "./operator-helper.ts";
import { marginServer } from "../apps/margin/server.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

import { restartExample } from "./restart-example.mjs";
import { pairForWebsite } from "./pair-website.mjs";
import { serveMargin } from "../scripts/serve-margin.mjs";
import { Registry } from "@agent/registry";

const origin = "http://margin.localhost:4321";
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function accessible(page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
async function createReader(page) {
  await addTestPasskey(page);
  await page.goto(origin);
  await button(page, "Create an account").click();
  await page.getByLabel("Display name").fill("Reader");
  await button(page, "Create passkey").click();
  await expect(page.getByText("Personal", { exact: true })).toBeVisible();
}
async function addBook(page, title) {
  await page.getByLabel("Book title").fill(title);
  await button(page, "Add book").click();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
}
async function personalLogin(page) {
  await page.goto(origin);
  await button(page, "Sign in with a passkey").click();
  await expect(page.getByText("Personal", { exact: true })).toBeVisible();
}

test("Margin personal sign-in works with the agent provider offline", async ({
  page,
}) => {
  const app = marginServer({
    filename: ":memory:",
    client: {
      issuer: "http://127.0.0.1:4310",
      id: randomUUID(),
      secret: randomBytes(32).toString("hex"),
    },
  });
  app.listen(4321, "127.0.0.1");
  await once(app, "listening");
  try {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto(origin);
    await accessible(page);
    await page.keyboard.press("Tab");
    await expect(button(page, "Sign in with a passkey")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "Continue with Agent" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Agent sign-in unavailable" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Return to Margin" }).click();
    await page.setViewportSize({ width: 360, height: 780 });
    await accessible(page);
    await button(page, "Create an account").click();
    await expect(page.getByLabel("Display name")).toBeFocused();
    await accessible(page);
    await page.getByLabel("Display name").fill("  ");
    await button(page, "Create passkey").click();
    await expect(page.getByRole("status")).toHaveText(/Choose a display name/);
    await button(page, "Back to sign in").click();
    await expect(button(page, "Sign in with a passkey")).toBeFocused();
    await createReader(page);
    await page.getByLabel("Book title").fill("  ");
    await button(page, "Add book").click();
    await expect(page.getByRole("alert")).toHaveText(/Enter a title/);
    await expect(page.getByRole("listitem")).toHaveCount(0);
    await addBook(page, "The Left Hand of Darkness");
    const byFilter = (name) => page.getByRole("link", { name, exact: true });
    await byFilter("To read 1").click();
    await button(page, "Mark finished").click();
    await expect(byFilter("To read 0")).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("listitem")).toHaveCount(0);
    await expect(page.getByText(/Nothing left to read/)).toBeVisible();
    await byFilter("Finished 1").click();
    await expect(button(page, "Mark unread")).toBeVisible();
    await accessible(page);
    await button(page, "Sign out").click();
    await expect(button(page, "Sign in with a passkey")).toBeVisible();
    await page.context().clearCookies();
    await personalLogin(page);
    await expect(page.getByText("The Left Hand of Darkness")).toBeVisible();
    await expect(button(page, "Mark unread")).toBeVisible();
    await addBook(page, "Things Fall Apart");
    await expect(byFilter("All 2")).toHaveAttribute("aria-current", "page");
    await byFilter("Finished 1").click();
    await expect(page.getByText("Things Fall Apart")).toHaveCount(0);
    await button(page, "Mark unread").click();
    await expect(byFilter("Finished 0")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await byFilter("To read 2").click();
    await expect(page.getByRole("listitem")).toHaveCount(2);
    await accessible(page);
    await addBook(page, "A".repeat(120));
    await page.setViewportSize({ width: 320, height: 640 });
    await accessible(page);
  } finally {
    app.closeAllConnections();
    await new Promise((done) => app.close(done));
  }
});
async function logout(page) {
  await button(page, "Sign out").click();
  await expect(button(page, "Sign in with a passkey")).toBeVisible();
  const response = await page.goto(origin + "/workspace");
  expect(response.status()).toBe(403);
  await expect(page.getByLabel("Book title")).toHaveCount(0);
}

test("Margin keeps the same-named human and agent separate across logout, restarts, CLI visits and revocation", async ({
  page: owner,
  browser,
}) => {
  test.setTimeout(90000);
  const registry = new Registry(
    resolve(".local/registry/socket"),
    "agent_test",
  );
  const home = await mkdtemp(join(tmpdir(), "margin-"));
  const personal = await browser.newContext();
  const reader = await personal.newPage();
  let app, client;
  const personalTitle = "A Room of One’s Own",
    agentTitle = "Invisible Cities";
  try {
    await createOperator(owner);
    await owner.getByRole("link", { name: /Manage websites/ }).click();
    await button(owner, "Use Margin example").click();
    await expect(owner.getByLabel("Application name")).toHaveValue("Margin");
    await expect(owner.getByLabel("Callback URL")).toHaveValue(
      origin + "/auth/agent/callback",
    );
    await button(owner, "Register application").click();
    client = await owner
      .locator(".ws-line")
      .filter({ has: button(owner, "Copy client ID") })
      .locator("code")
      .innerText();
    await expect(
      owner.getByText("npm run margin -- " + client, { exact: true }),
    ).toBeVisible();
    await expect(
      owner.getByText(
        "npm run margin:visit -- " + client + " <installation-id>",
        { exact: true },
      ),
    ).toBeVisible();
    await accessible(owner);
    const { runtime, installation } = await pairForWebsite(
      owner,
      home,
      /Margin · margin\.localhost/,
    );
    app = await serveMargin(registry, client, home);
    expect(app.child.pid).not.toBe(process.pid);

    // A person who picks the agent option can return without being signed in.
    await reader.goto(origin);
    await reader.getByRole("link", { name: "Continue with Agent" }).click();
    await expect(
      reader.getByRole("heading", { name: "Waiting for your agent" }),
    ).toBeVisible();
    await expect(reader.locator("output")).toBeHidden();
    await accessible(reader);
    await reader
      .getByRole("link", { name: "Return to margin.localhost" })
      .click();
    await expect(button(reader, "Sign in with a passkey")).toBeVisible();
    await createReader(reader);
    await addBook(reader, personalTitle);
    await expect(reader.locator(".who")).toContainText("Personal Reader");
    const conflict = await reader.goto(origin + "/auth/agent/start");
    expect(conflict.status()).toBe(409);
    await reader.goto(origin + "/workspace");
    await expect(reader.getByText(personalTitle)).toBeVisible();

    const fresh = await browser.newContext();
    try {
      const agent = await fresh.newPage();
      await agent.goto(origin);
      expect(await runtime.signIn(agent, client)).toBe("signed_in");
      await expect(agent.locator(".who")).toContainText("Agent Reader");
      await expect(agent.getByRole("listitem")).toHaveCount(0);
      await addBook(agent, agentTitle);
      await accessible(agent);
      await reader.setViewportSize({ width: 360, height: 790 });
      const offer = async () => {
        await reader.getByText("Link an agent", { exact: true }).click();
        await button(reader, "Create link code").click();
        return reader.locator(".relationship code").innerText();
      };
      const accept = async (code) => {
        if (!(await agent.getByLabel("Personal link code").isVisible()))
          await agent
            .getByText("Link a personal account", { exact: true })
            .click();
        await agent.getByLabel("Personal link code").fill(code);
        await button(agent, "Link these accounts").click();
      };
      const cancelled = await offer();
      await button(reader, "Cancel link").click();
      await accept(cancelled);
      await expect(agent.getByRole("alert")).toContainText("Code unavailable");
      const live = await offer();
      await accessible(reader);
      await accept(live);
      await expect(button(agent, "Unlink accounts")).toBeVisible();
      await reader.goto(origin + "/workspace");
      await expect(button(reader, "Unlink accounts")).toBeVisible();
      await expect(agent.getByText(personalTitle)).toHaveCount(0);
      await button(agent, "Unlink accounts").click();
      await accept(live);
      await expect(agent.getByRole("alert")).toContainText("Code unavailable");
      await reader.reload();
      await accept(await offer());
      await expect(button(agent, "Unlink accounts")).toBeVisible();
      await reader.goto(origin + "/workspace");
      await expect(reader.getByText(agentTitle)).toHaveCount(0);
      await expect(reader.getByText(personalTitle)).toBeVisible();
      await logout(agent);
    } finally {
      await fresh.close();
    }
    // Restart while the reader is signed in. The book persists, the session expires.
    await app.stop();
    app = undefined;
    app = await restartExample("scripts/margin.mjs", client, home);
    expect(app.origin).toBe(origin);
    expect((await reader.goto(origin + "/workspace")).status()).toBe(403);
    await expect(reader.getByText(personalTitle)).toHaveCount(0);
    await personal.clearCookies();
    await personalLogin(reader);
    await expect(button(reader, "Unlink accounts")).toBeVisible();
    await button(reader, "Unlink accounts").click();
    await expect(
      reader.getByText("Link an agent", { exact: true }),
    ).toBeVisible();
    await expect(reader.getByText(personalTitle)).toBeVisible();
    await expect(reader.getByRole("listitem")).toHaveCount(1);
    await logout(reader);

    const result = await promisify(execFile)(
      "npm",
      ["run", "--silent", "margin:visit", "--", client, installation],
      {
        env: { ...process.env, AGENT_TEST_DB: "1", AGENT_TEST_HOME: home },
        timeout: 20000,
      },
    );
    expect(result.stdout.trim()).toBe(
      "Reading list saved. Books 1 → 2. Signed out.",
    );
    // Both methods can use the same browser only after explicit sign-out.
    await reader.goto(origin);
    expect(await runtime.signIn(reader, client)).toBe("signed_in");
    await expect(reader.getByText(agentTitle)).toBeVisible();
    await expect(reader.getByText("Reading notes, volume 2")).toBeVisible();
    await reader.getByRole("link", { name: "To read 2", exact: true }).click();
    await expect(reader.getByRole("listitem")).toHaveCount(2);
    await expect(reader.getByText(agentTitle)).toBeVisible();
    await expect(reader.getByText(personalTitle)).toHaveCount(0);
    await logout(reader);
    await personalLogin(reader);
    await expect(reader.getByRole("listitem")).toHaveCount(1);
    await expect(reader.getByText(personalTitle)).toBeVisible();

    await owner.getByRole("button", { name: /runtime.*Reader/i }).click();
    await button(owner, "Revoke Notebook").click();
    await button(owner, "Confirm revocation").click();
    await expect(owner.getByText("Runtime revoked.")).toBeVisible();
    const denied = await browser.newContext();
    try {
      const blocked = await denied.newPage();
      await blocked.goto(origin);
      expect(await runtime.signIn(blocked, client)).toBe("denied");
      expect((await blocked.goto(origin + "/workspace")).status()).toBe(403);
    } finally {
      await denied.close();
    }
    await reader.reload();
    await expect(reader.getByText(personalTitle)).toBeVisible();
    await logout(reader);
    await personalLogin(reader);
    await expect(reader.getByText(personalTitle)).toBeVisible();
  } finally {
    await personal.close();
    await app?.stop();
    if (client)
      await registry.transaction((sql) =>
        sql.query(
          "DELETE FROM workspaces WHERE id=(SELECT workspace_id FROM development_sites WHERE id=$1)",
          [client],
        ),
      );
    await registry.close();
    await rm(home, { recursive: true, force: true });
  }
});
