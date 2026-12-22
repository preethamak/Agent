import { chromium, expect, test } from "@playwright/test";
import { join } from "node:path";
import { mkdtemp, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import AxeBuilder from "@axe-core/playwright";
import { createOperator } from "./operator-helper.ts";
import { pairPython, visitPython } from "./python-client.mjs";
import { pairReaderInstallation, approveReader } from "./pair-website.mjs";
import { restartExample } from "./restart-example.mjs";
import { browserOptions } from "../scripts/browser-options.mjs";
import { preparePilot } from "../scripts/prepare-pilot.mjs";
import { withHost } from "./codex-host/host.mjs";
import { registeredCallback } from "../packages/runtime/local.mjs";

test("An exact partner host proves DNS and its key before a real HTTPS return", async ({
  page,
}) => {
  test.setTimeout(390000);
  const home = process.env.AGENT_TEST_SOCKET;
  if (!home || process.env.AGENT_TEST_HTTPS !== "1")
    throw new Error("Requires HTTPS test Workers");
  const host = "partner.example.org";
  const callback = "https://" + host + "/auth/agent/callback";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const line = (name) =>
    page
      .locator(".ws-line")
      .filter({ has: button("Copy " + name) })
      .locator("code");
  await createOperator(page);
  await page.goto("/websites");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByLabel("Application name").fill("Notebook");
  await page.getByLabel("Callback URL").fill(callback);
  await button("Register application").click();
  await expect(line("TXT record name")).toHaveText("_agent." + host);
  await expect(page.getByRole("link", { name: "Pair a runtime" })).toHaveCount(
    0,
  );
  await expect(page.getByLabel("Public setup code")).toHaveCount(0);
  const id = await line("client ID").innerText();
  const value = await line("TXT value").innerText();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(audit.violations.map((x) => x.id)).toEqual([]);
  const studio = page.getByRole("link", { name: "Open integration studio" });
  await studio.click();
  await expect(
    page.getByText(/Verify the TXT record in Manage websites/),
  ).toBeVisible();
  await button("Settings").click();
  const config = JSON.parse(await page.locator("pre").innerText());
  expect(config).toMatchObject({
    client_id: id,
    environment: "partner",
    token_endpoint_auth_method: "private_key_jwt",
    redirect_uris: [callback],
    origin: "https://" + host,
  });
  expect(config).not.toHaveProperty("client_secret");
  expect(config.issuer).toBe("https://127.0.0.1:4310");
  expect(JSON.stringify(config)).not.toContain(value);
  await page.goto("/websites");
  await expect(line("client ID")).toHaveText(id);
  await writeFile(join(home, "partner.txt"), value);
  await button("Check DNS").click();
  await expect(
    page.getByRole("heading", { name: "Domain verified" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Pair a runtime" })).toHaveCount(
    0,
  );
  const setup = await promisify(execFile)(
    process.execPath,
    ["packages/identity/client-setup.mjs", id, callback],
    { env: { ...process.env, AGENT_TEST_DB: "1", AGENT_TEST_HOME: home } },
  );
  await page.getByLabel("Public setup code").fill(setup.stdout.trim());
  await button("Connect website").click();
  await expect(
    page.getByRole("link", { name: "Pair a runtime" }),
  ).toBeVisible();
  await expect(button("Copy demo command")).toHaveCount(0);
  await studio.click();
  await expect(page.getByText(/Domain and key verified/)).toBeVisible();
  await page.goto("/websites");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("link", { name: "Pair a runtime" }).click();
  await button("Create agent").click();
  await page.getByLabel("Agent name").fill("Reader");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create agent" })
    .click();
  await button("Pair runtime for Reader").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(host, { exact: true })).toBeVisible();
  await expect(dialog.getByText("Partner pilot")).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await page.getByLabel("Runtime name").fill("Notebook");
  await button("Create pairing request").click();
  await expect(
    dialog.getByText("Allowed sites · Notebook (" + host + ")"),
  ).toBeVisible();
  const { runtime } = await approveReader(page, home);
  await page.getByRole("link", { name: "Back to website" }).click();
  const access = page.getByRole("region", { name: "Runtime access" });
  await expect(access.getByText("Approved")).toBeVisible();
  await page.goto("/console");
  const secondHome = await mkdtemp(join(home, "mcp-"));
  const second =
    process.env.AGENT_SECOND_RUNTIME === "python"
      ? await pairReaderInstallation(
          page,
          secondHome,
          /Notebook · partner/,
          "Python MCP",
          pairPython,
        )
      : null;
  let issuer, website, browser;
  try {
    issuer = await restartExample("tests/worker-issuer.mjs", null, home);
    expect(await preparePilot(issuer.origin)).toBe(1);
    website = await restartExample("tests/partner-server.mjs", id, home);
    expect(await registeredCallback(id)).toBe(callback);
    browser = await chromium.launch({
      channel: "chromium",
      args: [
        ...browserOptions().args,
        "--host-resolver-rules=MAP partner.example.org:443 127.0.0.1:4456",
      ],
    });
    for (let n = 0; n < 2; n++) {
      const tab = await browser.newPage();
      await tab.goto(website.origin);
      expect(await runtime.signIn(tab, id)).toBe("signed_in");
      await expect(tab.getByText("Saved revisions: " + n)).toBeVisible();
      await tab.getByRole("button", { name: "Save revision" }).click();
      await expect(tab.getByText("Saved revisions: " + (n + 1))).toBeVisible();
      await tab.close();
    }
    if (second) {
      for (const revision of [2, 3])
        await visitPython(
          secondHome,
          second.installation,
          "journal",
          id,
          revision,
        );
    }
    await page.goto("/websites");
    await expect(access.getByText("Approved")).toHaveCount(second ? 2 : 1);
    if (second) await expect(access.getByText("Python MCP")).toBeVisible();
    // A visitor brings their own passkey, agent and keys. No shared team.
    const visitor = await browser.newPage({
      baseURL: "https://localhost:3210",
    });
    const guestHome = await mkdtemp(join(home, "visitor-"));
    const guestPython = await mkdtemp(join(home, "visitor-mcp-"));
    const guestButton = (name) =>
      visitor.getByRole("button", { name, exact: true });
    const lookup = "/api/visitors?host=" + host;
    const review = "/console?visit=" + host;
    visitor.setDefaultTimeout(10000);
    await createOperator(visitor, "Riley");
    await expect(visitor.getByRole("row")).toHaveCount(0);
    await visitor.setViewportSize({ width: 360, height: 790 });
    await visitor
      .getByText("Connect to another website", { exact: true })
      .click();
    await visitor.getByLabel("Website hostname").fill(host);
    await guestButton("Check website").click();
    await expect(visitor.locator("form").getByRole("alert")).toContainText(
      "Visitor sign-in is unavailable",
    );
    console.log("Visitor · Read private listing");
    expect((await visitor.request.get(lookup)).status()).toBe(404);
    console.log("Visitor · Open listing");
    await button("Open visitor access").click();
    await expect(button("Close visitor access")).toBeVisible();
    await page.goto(review);
    await expect(page).toHaveURL("https://localhost:3210/console?pair=" + id);
    await expect(
      page.getByRole("link", { name: "Back to website" }),
    ).toBeVisible();
    await page.goto("/websites");
    await expect(button("Close visitor access")).toBeVisible();
    const listing = await visitor.request.get(lookup);
    expect(listing.headers()["cache-control"]).toContain("no-store");
    expect(await listing.json()).toEqual({ id, host });
    expect((await visitor.request.get(lookup + "&host=" + host)).status()).toBe(
      404,
    );
    if (second) {
      await withHost({ home: guestPython }, async (_tools, call) => {
        const required = {
          status: "approval_required",
          review: "https://localhost:3210" + review,
        };
        expect(await call("agent_status", { site: host })).toEqual(required);
        expect(await call("agent_sign_in", { site: host })).toEqual(required);
        expect(await call("agent_status")).toEqual({ status: "idle" });
      });
    }
    // Independent owner, no CLI, key file, or pre-created agent.
    const human = await browser.newPage({ baseURL: "https://localhost:3210" });
    await createOperator(human, "Browser visitor");
    for (const step of ["cancel", "first", "return"]) {
      await human.goto(website.origin);
      await human.getByRole("link", { name: "Continue with Agent" }).click();
      // Real elapsed time crosses both the old proof and interaction limits.
      if (step === "first" && process.env.AGENT_SLOW_APPROVAL === "1")
        await new Promise((resolve) => setTimeout(resolve, 95000));
      const pop = human.waitForEvent("popup", { timeout: 10000 });
      await human
        .getByRole("button", { name: "Continue in this browser" })
        .click();
      const approval = await pop;
      await expect(
        approval.getByRole("heading", { name: "Sign in to " + host }),
      ).toBeVisible({ timeout: 15000 });
      if (step === "cancel") {
        await approval
          .getByRole("button", { name: "Cancel", exact: true })
          .press("Enter")
          .catch((e) => {
            if (!approval.isClosed()) throw e;
          });
        await expect(
          human.getByRole("status").filter({ hasText: "Cancelled" }),
        ).toBeVisible();
        continue;
      }
      if (step === "first")
        await expect(approval.getByText(/Approving creates/)).toBeVisible();
      else
        await expect(approval.getByRole("combobox")).toContainText("My agent");
      await approval
        .getByRole("button", { name: "Approve and continue" })
        .press("Enter")
        .catch((e) => {
          if (!approval.isClosed()) throw e;
        });
      await expect(
        human.getByText("Saved revisions: " + (step === "first" ? 0 : 1)),
      ).toBeVisible({ timeout: 18000 });
      if (step === "first")
        await human.getByRole("button", { name: "Save revision" }).click();
      await expect(human.getByText("Saved revisions: 1")).toBeVisible();
      await human.getByRole("button", { name: "Sign out" }).click();
    }
    await human.goto("/console");
    await expect(
      human.getByRole("row").filter({ hasText: "My agent" }),
    ).toHaveCount(1);
    const accountButton = (name) =>
      human.getByRole("button", { name, exact: true });
    await accountButton("1 runtime for My agent").click();
    await accountButton("Revoke Browser sign-in").click();
    await accountButton("Confirm revocation").click();
    await expect(
      human.getByText("Runtime revoked.", { exact: true }),
    ).toBeVisible();
    await human.goto(website.origin);
    await human.getByRole("link", { name: "Continue with Agent" }).click();
    const retry = human.waitForEvent("popup");
    await accountButton("Continue in this browser").click();
    const removed = await retry;
    await removed.getByRole("button", { name: "Approve and continue" }).click();
    await expect(
      removed.getByText(/browser’s access was revoked/),
    ).toBeVisible();
    await removed.close();
    await human.close();
    console.log(
      "Browser consent · cancel, create, sign, save and return passed",
    );
    console.log("Visitor · Review host");
    await visitor.goto(review);
    await expect(
      visitor.getByRole("heading", { name: "Choose an agent" }),
    ).toBeVisible();
    await expect(guestButton("Create agent")).toBeVisible();
    await guestButton("Create agent").click();
    await visitor.getByLabel("Agent name").fill("Reader");
    await visitor
      .getByRole("dialog")
      .getByRole("button", { name: "Create agent" })
      .click();
    const startPair = async (label) => {
      await expect(guestButton("Pair runtime for Reader")).toBeVisible();
      await guestButton("Pair runtime for Reader").click();
      const panel = visitor.getByRole("dialog");
      await expect(panel.getByText(host, { exact: true })).toBeVisible();
      await expect(panel.getByRole("checkbox")).toHaveCount(0);
      await visitor.getByLabel("Runtime name").fill(label);
      await guestButton("Create pairing request").click();
      await expect(panel.getByText("Allowed sites · " + host)).toBeVisible();
    };
    console.log("Visitor · Pair visitor");
    await startPair("Pocket");
    const guest = await approveReader(visitor, guestHome);
    const openGuest = async (site) => {
      const tab = await browser.newPage();
      tab.setDefaultTimeout(10000);
      await tab.goto(website.origin);
      return { tab, status: await guest.runtime.signIn(tab, site) };
    };
    console.log("Visitor · Sign in by hostname");
    const first = await openGuest(host);
    expect(first.status).toBe("signed_in");
    await expect(first.tab.getByText("Saved revisions: 0")).toBeVisible();
    await first.tab.getByRole("button", { name: "Save revision" }).click();
    await expect(first.tab.getByText("Saved revisions: 1")).toBeVisible();
    await first.tab.getByRole("button", { name: "Sign out" }).click();
    await first.tab.close();
    let saved = 1;
    if (second) {
      console.log("Visitor · Pair Python");
      await startPair("Travel");
      const other = await approveReader(visitor, guestPython, pairPython);
      console.log("Visitor · Start host");
      await withHost(
        { home: guestPython, id: other.installation, examples: true },
        async (_tools, call) => {
          expect(await call("agent_status", { site: host })).toEqual({
            status: "ready",
            identity: "selected",
          });
          expect(await call("agent_sign_in", { site: host })).toEqual({
            status: "signed_in",
          });
          expect(await call("reference_state")).toEqual({
            status: "verified",
            revisions: 1,
          });
          expect(await call("fieldnotes_save_revision")).toEqual({
            status: "verified",
            before: 1,
            after: 2,
          });
          expect(await call("agent_sign_out")).toEqual({
            status: "signed_out",
          });
        },
      );
      saved = 2;
    }
    console.log("Visitor · Return in clean context");
    const back = await openGuest(host);
    expect(back.status).toBe("signed_in");
    await expect(back.tab.getByText("Saved revisions: " + saved)).toBeVisible();
    await back.tab.close();
    await visitor.goto("/websites");
    await expect(visitor.getByText(host, { exact: true })).toHaveCount(0);
    await visitor.close();
    await page.reload();
    await expect(access.getByText("Approved")).toHaveCount(second ? 2 : 1);
    await expect(access).not.toContainText("Pocket");
    console.log("Visitor · Close listing");
    await button("Close visitor access").click();
    await expect(button("Open visitor access")).toBeVisible();
    expect((await page.request.get(lookup)).status()).toBe(404);
    console.log("Visitor · Check revocation");
    const closed = await openGuest(id);
    expect(closed.status).toBe("denied");
    await closed.tab.close();
    console.log("Visitor · Check publisher");
    const stillOwner = await browser.newPage();
    await stillOwner.goto(website.origin);
    expect(await runtime.signIn(stillOwner, id)).toBe("signed_in");
    await expect(
      stillOwner.getByText("Saved revisions: " + (second ? 4 : 2)),
    ).toBeVisible();
    await stillOwner.close();
    await button("Disable website").click();
    await button("Confirm disable").click();
    await expect(
      page.getByText(/Website disabled\. New sign-ins/),
    ).toBeVisible();
    expect(await registeredCallback(id)).toBeNull();
  } finally {
    console.log("Visitor · Clean up");
    await browser?.close();
    await website?.stop();
    await issuer?.stop();
  }
});
