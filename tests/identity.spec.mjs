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
    const payload = await page.locator("output").innerText({ timeout: 3000 });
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
