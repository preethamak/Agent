import { test, expect } from "@playwright/test";
import { randomBytes, generateKeyPairSync, sign } from "node:crypto";
import { once } from "node:events";
import { createTestIssuer, issuer } from "../apps/issuer/fixture.mjs";
import { siteFixture } from "./site.mjs";
const sites = ["board", "notes"].map((client_id, i) => ({
  client_id,
  client_secret: randomBytes(32).toString("hex"),
  redirect_uris: ["http://127.0.0." + (2 + i) + ":" + (4311 + i) + "/callback"],
  subject_type: "pairwise",
  token_endpoint_auth_method: "client_secret_post",
}));
import { Registry } from "@agent/registry";
import { resolve } from "node:path";
const registry = new Registry(resolve(".local/registry/socket"), "agent_test");
const workspace = randomBytes(32).toString("hex");
const keys = new Map(),
  installations = new Map();
let atlas;
async function seed() {
  atlas = await registry.change(workspace, { action: "create", name: "Atlas" });
  const lyra = await registry.change(workspace, {
    action: "create",
    name: "Lyra",
  });
  for (const alias of ["alpha", "beta", "other"]) {
    const pair = generateKeyPairSync("ed25519");
    keys.set(alias, pair.privateKey);
    installations.set(
      alias,
      await registry.enroll(
        workspace,
        alias === "other" ? lyra : atlas,
        pair.publicKey.export({ type: "spki", format: "pem" }),
        ["board", "notes"],
      ),
    );
  }
}
const servers = [],
  fixtures = [];
async function listen(server, address) {
  const url = new URL(address);
  servers.push(server);
  server.listen(Number(url.port), url.hostname);
  await once(server, "listening");
}
test.beforeAll(async () => {
  await seed();
  await listen(createTestIssuer(sites, registry), issuer);
  for (const site of sites) {
    const fixture = await siteFixture(issuer, site);
    fixtures.push(fixture);
    await listen(fixture.server, site.redirect_uris[0]);
  }
});
test.afterAll(async () => {
  await registry.close();
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
});

async function visit(browser, app, installation, expected) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const redirect = app.redirect_uris[0];
    const site = new URL(redirect).origin;
    await page.goto(site);
    await page.getByRole("link", { name: "Continue with Agent" }).click();
    const target = new URL(page.url());
    if (target.origin !== issuer || !target.pathname.startsWith("/confirm/"))
      throw new Error("Expected issuer confirmation");
    const payload = await page.locator("output").textContent({ timeout: 3000 });
    const challenge = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (
      challenge.issuer !== issuer ||
      challenge.site !== app.client_id ||
      challenge.redirect !== redirect ||
      challenge.scope !== "openid" ||
      challenge.expires < Date.now() ||
      target.pathname !== "/confirm/" + challenge.uid
    )
      throw new Error("Unexpected sign-in context");
    const signature = sign(
      null,
      Buffer.from(payload),
      keys.get(installation),
    ).toString("base64url");
    const proof = await context.request.post(target.href, {
      data: { installation: installations.get(installation), signature },
      maxRedirects: 0,
    });
    if (expected === "denied") {
      expect(proof.status()).toBe(403);
      return;
    }
    expect([302, 303]).toContain(proof.status());
    const resume = new URL(proof.headers().location, issuer);
    if (resume.origin !== issuer) throw new Error("Unexpected resume origin");
    await page.goto(resume.href);
    if (page.url() !== site + "/workspace")
      throw new Error("Sign-in did not reach the site workspace");
    await expect(page.locator("p")).toHaveText("Saved revisions: " + expected);
    await page.getByRole("button", { name: "Save revision" }).click();
    await expect(page.locator("p")).toHaveText(
      "Saved revisions: " + (expected + 1),
    );
    await page.reload();
    await expect(page.locator("p")).toHaveText(
      "Saved revisions: " + (expected + 1),
    );
  } finally {
    await context.close();
  }
}
test("Two enrolled keys preserve an agent across two websites and clean visits", async ({
  browser,
}) => {
  for (const [i, app] of sites.entries()) {
    let count = 0;
    for (let round = 0; round < 2; round++)
      for (const installation of ["alpha", "beta"])
        await visit(browser, app, installation, count++);
    expect(fixtures[i].accounts.size).toBe(1);
    expect([...fixtures[i].accounts.values()][0].updates).toBe(4);
  }
  const [a, b] = fixtures.map((f) => [...f.accounts.values()][0]);
  expect(a.subject === b.subject).toBe(false);
  await visit(browser, sites[0], "other", 0);
  expect(fixtures[0].accounts.size).toBe(2);
  await registry.revoke(workspace, installations.get("alpha"));
  await visit(browser, sites[0], "alpha", "denied");
  await visit(browser, sites[0], "beta", 4);
  await registry.change(workspace, {
    action: "suspend",
    id: atlas,
    version: 1,
  });
  await visit(browser, sites[0], "beta", "denied");
  await registry.change(workspace, { action: "resume", id: atlas, version: 2 });
  await visit(browser, sites[0], "beta", 5);
});

import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import AxeBuilder from "@axe-core/playwright";
import { createOperator } from "./operator-helper.ts";
import { openRuntime, pairRuntime } from "../packages/runtime/local.mjs";

async function pairedVisit(browser, runtime, index, expected) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const app = sites[index];
    await page.goto(new URL(app.redirect_uris[0]).origin);
    const result = await runtime.signIn(page, app.client_id);
    if (expected === "denied") {
      expect(result).toBe("denied");
      return;
    }
    expect(result).toBe("signed_in");
    await expect(page.locator("p")).toHaveText("Saved revisions: " + expected);
    await page.getByRole("button", { name: "Save revision" }).click();
    await expect(page.locator("p")).toHaveText(
      "Saved revisions: " + (expected + 1),
    );
    await page.reload();
    await expect(page.locator("p")).toHaveText(
      "Saved revisions: " + (expected + 1),
    );
  } finally {
    await context.close();
  }
}

async function panelScan(page) {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
  const panel = page.getByRole("dialog");
  expect(await panel.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
    true,
  );
}
async function proveFromTerminal(page, directory) {
  const panel = page.getByRole("dialog");
  const id = await panel.locator('code[aria-label="request ID"]').innerText();
  const output = execFileSync(process.execPath, ["scripts/pair-runtime.mjs"], {
    env: { ...process.env, AGENT_TEST_DB: "1", AGENT_TEST_HOME: directory },
    input: id + "\n",
    encoding: "utf8",
    timeout: 15000,
  });
  expect(output.includes("PRIVATE KEY") || output.includes(id)).toBe(false);
  const installation = output.match(/Installation ([0-9a-f-]+)/)?.[1];
  const fingerprint = output.match(/Fingerprint ([0-9a-f ]+)/)?.[1];
  if (!fingerprint || !installation)
    throw new Error("Missing runtime confirmation");
  expect(
    (await stat(join(directory, installation, "identity.pem"))).mode & 0o777,
  ).toBe(0o600);
  await panel.getByRole("button", { name: "Check for proof" }).click();
  await expect(panel.getByTestId("key-fingerprint")).toHaveText(fingerprint);
  return openRuntime(installation, directory);
}
test("Passkey owner pairs a CLI runtime, rotates mid-login and revokes access across both sites", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const directory = await mkdtemp(join(tmpdir(), "agent-runtime-"));
  try {
    await page.setViewportSize({ width: 360, height: 780 });
    await createOperator(page);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Create agent").click();
    await page.getByLabel("Agent name").fill("Cedar");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Create agent" })
      .click();
    await button("Pair runtime for Cedar").click();
    await expect(page.getByLabel("Runtime name")).toBeVisible();
    await panelScan(page);
    await page.getByLabel("Runtime name").fill("Laptop");
    await page.getByLabel("Board", { exact: true }).check();
    await page.getByLabel("Notes", { exact: true }).check();
    await button("Create pairing request").click();
    await expect(button("Check for proof")).toBeVisible();
    await panelScan(page);
    const first = await proveFromTerminal(page, directory);
    // Keep all eight groups easy to compare on a phone.
    const rows = await page.getByTestId("key-fingerprint").evaluate((node) => {
      const lines = new Map();
      const text = node.firstChild;
      for (let i = 0; i < 8; i++) {
        const range = document.createRange();
        range.setStart(text, i * 5);
        range.setEnd(text, i * 5 + 4);
        const y = range.getBoundingClientRect().top;
        lines.set(y, (lines.get(y) || 0) + 1);
      }
      return [...lines.values()];
    });
    expect(rows).toEqual([4, 4]);
    await expect(button("Approve runtime")).toBeDisabled();
    await panelScan(page);
    await pairedVisit(browser, first, 0, "denied");
    await page.getByLabel("The fingerprints match").check();
    await button("Approve runtime").click();
    await expect(page.getByText("Runtime paired.")).toBeVisible();
    await panelScan(page);
    for (const i of [0, 1]) await pairedVisit(browser, first, i, 0);

    await page.setViewportSize({ width: 1280, height: 840 });

    // A separate installation only has permission for Board. Cancelling the first
    // request leaves the existing installation untouched.
    await page.getByLabel("Runtime name").fill("Desktop");
    await page.getByLabel("Board", { exact: true }).check();
    await button("Create pairing request").click();
    await button("Cancel request").click();
    await expect(page.getByText("Request cancelled.")).toBeVisible();
    await page.getByLabel("Runtime name").fill("Desktop");
    await page.getByLabel("Board", { exact: true }).check();
    await button("Create pairing request").click();
    const id = await page
      .getByRole("dialog")
      .locator('code[aria-label="request ID"]')
      .innerText();
    const paired = await pairRuntime(id, { test: true, directory });
    const desktop = await openRuntime(paired.installation, directory);
    await button("Check for proof").click();
    await expect(page.getByTestId("key-fingerprint")).toHaveText(
      paired.fingerprint,
    );
    await page.getByLabel("The fingerprints match").check();
    await button("Approve runtime").click();
    await expect(button("Rotate key for Desktop")).toBeVisible();
    await pairedVisit(browser, desktop, 1, "denied");
    await button("Rotate key for Laptop").click();
    const replacement = await proveFromTerminal(page, directory);
    await pairedVisit(browser, first, 0, 1);
    await pairedVisit(browser, replacement, 0, "denied");
    await page.getByLabel("The fingerprints match").check();

    // Hold one local site callback until the owner's rotation commits.
    const context = await browser.newContext();
    try {
      const pending = await context.newPage();
      const origin = new URL(sites[0].redirect_uris[0]).origin;
      await pending.goto(origin);
      let rotated = false;
      fixtures[0].onNextExchange(async () => {
        await button("Approve rotation").click();
        await expect(page.getByText("Key rotated.")).toBeVisible();
        rotated = true;
      });
      await expect(first.signIn(pending, "board")).rejects.toThrow(
        "Site sign-in failed",
      );
      expect(rotated).toBe(true);
      await expect(
        pending.getByRole("button", { name: "Save revision" }),
      ).toHaveCount(0);
    } finally {
      await context.close();
    }
    for (const i of [0, 1]) {
      await pairedVisit(browser, first, i, "denied");
      await pairedVisit(browser, replacement, i, i === 0 ? 2 : 1);
    }
    const access = await page.context().newPage();
    await access.setViewportSize({ width: 360, height: 780 });
    await access.goto("/console/access");
    await access.getByText("Remove access to Board", { exact: true }).click();
    await access
      .getByRole("button", { name: "Confirm removal from Board" })
      .click();
    await expect(
      access.getByText("Remove access to Board", { exact: true }),
    ).toHaveCount(0);
    await expect(
      access
        .getByRole("listitem")
        .getByText("Sign-in allowed", { exact: true }),
    ).toHaveCount(2);
    expect(
      await access.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await access.close();
    await pairedVisit(browser, replacement, 0, "denied");
    await pairedVisit(browser, replacement, 1, 2);
    await button("Revoke Laptop").click();
    await button("Confirm revocation").click();
    await expect(page.getByText("Runtime revoked.")).toBeVisible();
    for (const i of [0, 1])
      await pairedVisit(browser, replacement, i, "denied");
    await pairedVisit(browser, desktop, 0, 3);
    await pairedVisit(browser, desktop, 1, "denied");
    await button("Revoke Desktop").click();
    await button("Confirm revocation").click();
    await expect(button("Revoke Desktop")).toHaveCount(0);
    await button("Close runtime settings").click();
    await expect(button("Pair runtime for Cedar")).toBeVisible();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
