import { test, expect } from "@playwright/test";
import { mkdtemp, rm, stat, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import AxeBuilder from "@axe-core/playwright";
import { DatabaseSync } from "node:sqlite";
import { Registry } from "@agent/registry";
import { marginCallback } from "@agent/identity/development";
import { registeredCallback } from "../packages/runtime/local.mjs";
import { createOperator, addTestPasskey } from "./operator-helper.ts";
import { pairForWebsite, pairReaderInstallation } from "./pair-website.mjs";
import { pairPython, visitPython } from "./python-client.mjs";
import { visitWithCodex, checkIdentityOnly } from "./codex-host/visit.mjs";
import { runTrial } from "./agent-trial.mjs";
import { restartExample } from "./restart-example.mjs";
import { installWebsite } from "./installed-sdk.mjs";

const providerCommand =
  process.env.AGENT_TEST_HTTPS === "1"
    ? "export AGENT_PILOT_ORIGIN=https://localhost:3210 AGENT_PILOT_ISSUER=https://127.0.0.1:4310"
    : "npm run issuer:dev";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const journalCallback = "http://127.0.0.97:4397/callback";

async function runSetup(
  home,
  id,
  callback,
  program = "packages/identity/client-setup.mjs",
) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [program, id, callback],
    { env: { ...process.env, AGENT_TEST_DB: "1", AGENT_TEST_HOME: home } },
  );
  return stdout.trim();
}
async function connectSite(page, home, id, callback, program) {
  const setup = (root, client, target) =>
    runSetup(root, client, target, program);
  const disclosure = page.getByText("Use a shared provider", { exact: true });
  await disclosure.focus();
  // A newly rendered panel must not take focus back on the next frame.
  expect(
    await disclosure.evaluate(
      (control) =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            resolve(document.activeElement === control),
          ),
        ),
    ),
  ).toBe(true);
  await page.keyboard.press("Enter");
  const input = page.getByLabel("Public setup code");
  await expect(input).toBeVisible();
  await expect(
    page.getByText("npm run client:setup -- " + id + " " + callback, {
      exact: true,
    }),
  ).toBeVisible();
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await input.fill("incomplete");
  await button(page, "Connect website").click();
  await expect(input).toBeFocused();
  await expect(page.getByText(/Paste the complete public code/)).toBeVisible();
  const proof = await setup(home, id, callback);
  expect(/^site-v1\.[\w-]{122}\.[\w-]{86}$/.test(proof)).toBe(true);
  const path = join(home, "websites", id, "client.json");
  expect((await stat(path)).mode & 0o777).toBe(0o600);
  expect(
    (await setup(home, id, callback)).split(".")[1] === proof.split(".")[1],
  ).toBe(true);
  await expect(
    setup(
      home,
      id,
      callback === marginCallback ? journalCallback : marginCallback,
    ),
  ).rejects.toThrow();
  await chmod(path, 0o644);
  try {
    await expect(setup(home, id, callback)).rejects.toThrow();
  } finally {
    await chmod(path, 0o600);
  }
  await input.fill(proof);
  await input.press("Enter");
  await expect(page.getByText(providerCommand, { exact: true })).toBeVisible();
  await expect(
    page.getByText("npm run site:serve -- " + id, { exact: true }),
  ).toBeVisible();
  await expect(button(page, "Copy demo command")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

async function visit(
  browser,
  runtime,
  id,
  origin,
  previous,
  prepare,
  trial = false,
) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await prepare?.(page);
    await page.goto(origin);
    expect(await runtime.signIn(page, id)).toBe("signed_in");
    const signedInAt = performance.now();
    if (origin === new URL(marginCallback).origin) {
      const books = page.getByRole("listitem");
      await expect(books).toHaveCount(previous);
      if (previous && !trial)
        await expect(
          page.getByText("Notebook 1", { exact: true }),
        ).toBeVisible();
      const title = "Notebook " + (previous + 1);
      await page.getByLabel("Book title").fill(title);
      await button(page, "Add book").click();
      await expect(page.getByText(title, { exact: true })).toBeVisible();
      await page.reload();
      await expect(books).toHaveCount(previous + 1);
      await expect(page.getByText(title, { exact: true })).toBeVisible();
    } else {
      const saved = page.locator('[data-agent-session="active"]');
      await expect(saved).toHaveText("Saved revisions: " + previous);
      await button(page, "Save revision").click();
      await expect(saved).toHaveText("Saved revisions: " + (previous + 1));
      await page.reload();
      await expect(saved).toHaveText("Saved revisions: " + (previous + 1));
    }
    if (trial) {
      await button(page, "Sign out").click();
      await expect(
        page.getByRole("link", { name: "Continue with Agent" }),
      ).toBeVisible();
    }
    return signedInAt;
  } finally {
    await context.close();
  }
}

function account(home, folder, id) {
  const db = new DatabaseSync(join(home, folder, id + ".sqlite"), {
    readOnly: true,
  });
  try {
    const accounts = db
      .prepare(
        folder === "margin"
          ? "SELECT id,subject FROM accounts WHERE kind='agent'"
          : "SELECT id,subject FROM agent_accounts",
      )
      .all();
    expect(accounts.length).toBe(1);
    return accounts[0];
  } finally {
    db.close();
  }
}

async function publicKeys(request, origin) {
  const response = await request.get(
    origin + "/.well-known/openid-configuration",
  );
  const metadata = await response.json();
  expect(metadata.issuer).toBe(origin);
  expect(new URL(metadata.jwks_uri).origin).toBe(origin);
  const { keys } = await (await request.get(metadata.jwks_uri)).json();
  expect(new Set(keys.map((key) => key.kid)).size).toBe(keys.length);
  for (const key of keys) {
    expect(Object.keys(key).sort()).toEqual([
      "alg",
      "e",
      "kid",
      "kty",
      "n",
      "use",
    ]);
    expect(key).toMatchObject({
      alg: "RS256",
      use: "sig",
      kty: "RSA",
      kid: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    });
  }
  return keys;
}

async function cliVisit(home, command, id, installation, expected) {
  const { stdout } = await promisify(execFile)(
    "npm",
    ["run", "--silent", command, "--", id, installation],
    {
      env: { ...process.env, AGENT_TEST_DB: "1", AGENT_TEST_HOME: home },
      timeout: 20000,
    },
  );
  expect(stdout.trim()).toBe(expected);
}

const trial = process.env.npm_lifecycle_event === "trial:agent";
const scenario = trial
  ? "External planner on two websites and two installations"
  : "One agent returns through two installations on two websites across issuer and website restarts";
test(scenario, async ({ page, browser, request }) => {
  const runtimeName = process.env.AGENT_SECOND_RUNTIME ?? "node";
  const host = process.env.AGENT_MCP_HOST;
  if (
    !["python", "node"].includes(runtimeName) ||
    (host !== undefined && (host !== "codex" || runtimeName !== "python"))
  )
    throw new Error("Invalid runtime or MCP host selection");
  const python = runtimeName === "python";
  const visitSecond = host === "codex" ? visitWithCodex : visitPython;
  test.info().annotations.push({
    type: "second installation",
    description:
      host === "codex"
        ? "Python through Codex app-server"
        : python
          ? "Python SDK"
          : "Node CLI",
  });
  test.setTimeout(trial ? 720000 : python ? 210000 : 120000);
  const home = await mkdtemp(join(tmpdir(), "shared-issuer-"));
  const db = new Registry(resolve(".local/registry/socket"), "agent_test");
  const managed = process.env.AGENT_TEST_KMS === "1";
  test.info().annotations.push({
    type: "issuer signer",
    description: managed ? "AWS SDK with simulated KMS" : "local RSA",
  });
  let retired = false;
  const startIssuer = () => {
    if (process.env.AGENT_TEST_ISSUER_WORKER === "1")
      return restartExample(
        "tests/worker-issuer.mjs",
        retired ? "retired" : null,
        home,
      );
    if (managed)
      return restartExample(
        "tests/kms-issuer.mjs",
        retired ? "retired" : null,
        home,
      );
    return restartExample(
      retired ? "scripts/issuer-dev.mjs" : "tests/rotating-issuer.mjs",
      null,
      home,
    );
  };
  const packed = process.env.AGENT_TEST_SDK === "1";
  const backend = process.env.AGENT_WEBSITE_SDK ?? "node";
  if (
    !["node", "python", "java"].includes(backend) ||
    (backend !== "node" && !packed)
  )
    throw new Error("Invalid website SDK");
  test
    .info()
    .annotations.push({ type: "Fieldnotes SDK", description: backend });
  const journalHome = packed ? join(home, "consumer") : home;
  let consumer;
  const startSite = (id) =>
    id === journal && consumer
      ? restartExample(consumer.launcher, id, journalHome)
      : restartExample("scripts/site-serve.mjs", id, home);
  const clientId = () =>
    page
      .locator(".ws-line")
      .filter({ has: button(page, "Copy client ID") })
      .locator("code")
      .innerText({ timeout: 6000 });
  let margin, journal, issuer, reading, notes, personal;
  try {
    if (packed) {
      consumer =
        await test.step("Install and type-check the SDK outside the workspace", () =>
          installWebsite(journalHome));
    }
    await createOperator(page);
    await page.goto("/websites");
    await button(page, "Use Margin example").click();
    await button(page, "Register application").click();
    margin = await clientId();
    await page.setViewportSize({ width: 360, height: 780 });
    await connectSite(page, home, margin, marginCallback);
    await page.setViewportSize({ width: 1280, height: 850 });
    await button(page, "Register website").click();
    await page.getByLabel("Application name").fill("Fieldnotes");
    await page.getByLabel("Callback URL").fill(journalCallback);
    await button(page, "Register application").click();
    journal = await clientId();
    await connectSite(
      page,
      journalHome,
      journal,
      journalCallback,
      consumer?.setup,
    );
    await page.reload();
    await expect(
      page.getByText(providerCommand, { exact: true }),
    ).toBeVisible();
    const scopes = [/Margin · margin\.localhost/, /Fieldnotes · 127/];
    const { runtime, installation } = await pairForWebsite(page, home, scopes);
    const secondHome = await mkdtemp(join(home, "cli-"));
    const second = await pairReaderInstallation(
      page,
      secondHome,
      scopes,
      python ? "Python MCP" : "Office",
      python ? pairPython : undefined,
    );
    expect(installation !== second.installation).toBe(true);
    issuer = await startIssuer();
    const keys = await publicKeys(request, issuer.origin);
    expect(keys).toHaveLength(2);
    reading = await startSite(margin);
    notes = await startSite(journal);
    if (trial) {
      await runTrial(
        async ({ kind, runtime: driver, action, before }) => {
          const [id, site] =
            kind === "margin" ? [margin, reading] : [journal, notes];
          if (driver === "python")
            await visitWithCodex(
              secondHome,
              second.installation,
              kind,
              id,
              before,
              action,
            );
          else
            await visit(
              browser,
              runtime,
              id,
              site.origin,
              before,
              undefined,
              true,
            );
        },
        (kind) =>
          kind === "margin"
            ? account(home, "margin", margin)
            : account(journalHome, "journals", journal),
      );
      return;
    }
    let restarts = 0;
    async function restart() {
      await issuer.stop();
      issuer = await startIssuer();
      restarts++;
    }
    // A browser route fires on the initial navigation in a redirect chain.
    // Hold the issuer's completed response until the replacement server is ready.
    async function pauseOnReturn(tab, origin, pause) {
      await tab.route(
        (url) => url.origin === origin,
        async (route) => {
          const response = await route.fetch({ maxRedirects: 0 });
          expect([302, 303]).toContain(response.status());
          await pause();
          await route.fulfill({ response });
        },
        { times: 1 },
      );
    }

    // Let the real browser reach the confirmation page, then pause immediately
    // before the connector sends its proof. Keep the normal Playwright transport.
    await visit(browser, runtime, margin, reading.origin, 0, async (tab) => {
      const client = tab.context().request;
      const post = client.post.bind(client);
      client.post = async (...args) => {
        client.post = post;
        await expect(
          tab.getByRole("heading", { name: "Waiting for your agent" }),
        ).toBeVisible();
        await restart();
        return post(...args);
      };
    });
    expect(restarts).toBe(1);
    const signedInAt = await visit(
      browser,
      runtime,
      journal,
      notes.origin,
      0,
      async (tab) => {
        await pauseOnReturn(tab, issuer.origin, restart);
      },
    );
    if (consumer && backend === "node") {
      // Includes automated approvals, the Margin visit and two issuer restarts.
      const elapsed = Math.round(signedInAt - consumer.setupStarted);
      console.log(
        "First callback · scripted Fieldnotes setup to verified session · " +
          elapsed +
          " ms",
      );
    }
    expect(restarts).toBe(2);
    const readerAccount = account(home, "margin", margin),
      writerAccount = account(journalHome, "journals", journal);
    expect(readerAccount.subject !== writerAccount.subject).toBe(true);
    await issuer.stop();
    // A human account remains available while only the provider is down.
    personal = await browser.newContext();
    const human = await personal.newPage();
    await addTestPasskey(human);
    await human.goto(reading.origin);
    await button(human, "Create an account").click();
    await human.getByLabel("Display name").fill("Reader");
    await button(human, "Create passkey").click();
    await expect(human.getByText("Personal", { exact: true })).toBeVisible();
    await expect(human.getByRole("listitem")).toHaveCount(0);
    issuer = await startIssuer();
    expect(await publicKeys(request, issuer.origin)).toEqual(keys);
    if (managed) {
      // An approved interaction must not produce a website account session
      // while signing is unavailable, even if the issuer can serve discovery.
      await issuer.step("offline");
      const outage = await browser.newContext();
      try {
        const denied = await outage.newPage();
        await denied.goto(reading.origin);
        await expect(runtime.signIn(denied, margin)).rejects.toThrow(
          "Site sign-in failed",
        );
        expect(
          (await denied.goto(reading.origin + "/workspace")).status(),
        ).toBe(403);
        expect(await publicKeys(request, issuer.origin)).toEqual(keys);
        await human.reload();
        await expect(
          human.getByText("Personal", { exact: true }),
        ).toBeVisible();
        await expect(human.getByRole("listitem")).toHaveCount(0);
        await expect(stat(join(home, "issuer"))).rejects.toMatchObject({
          code: "ENOENT",
        });
      } finally {
        await outage.close();
        await issuer.step("recover");
      }
    }
    // The approval was completed using the old handler. Exchange its code
    // under the next key without stopping the issuer or either website.
    await visit(browser, runtime, margin, reading.origin, 1, async (tab) => {
      await pauseOnReturn(tab, issuer.origin, () => issuer.step("rotate"));
    });
    const overlap = await publicKeys(request, issuer.origin);
    expect(overlap).toHaveLength(3);
    expect(overlap[0]).toEqual(keys[1]);
    expect(overlap[2]).toEqual(keys[0]);
    await visit(browser, runtime, journal, notes.origin, 1);
    await issuer.step("retire");
    const rotated = overlap.slice(0, 2);
    expect(await publicKeys(request, issuer.origin)).toEqual(rotated);
    retired = true;
    // A second, separately paired CLI installation starts a fresh browser per visit.
    for (const before of [2, 3]) {
      if (before === 3) {
        await reading.stop();
        await notes.stop();
        reading = await startSite(margin);
        notes = await startSite(journal);
        await human.goto(reading.origin);
        await button(human, "Sign in with a passkey").click();
        await expect(
          human.getByText("Personal", { exact: true }),
        ).toBeVisible();
      }
      if (python) {
        await visitSecond(
          secondHome,
          second.installation,
          "margin",
          margin,
          before,
        );
        await visitSecond(
          secondHome,
          second.installation,
          "journal",
          journal,
          before,
        );
      } else {
        await cliVisit(
          secondHome,
          "margin:visit",
          margin,
          second.installation,
          `Reading list saved. Books ${before} → ${before + 1}. Signed out.`,
        );
        await cliVisit(
          secondHome,
          "site:visit",
          journal,
          second.installation,
          `Journal saved. Revisions ${before} → ${before + 1}`,
        );
      }
    }
    for (const [folder, id, previous] of [
      ["margin", margin, readerAccount],
      ["journals", journal, writerAccount],
    ]) {
      const current = account(id === journal ? journalHome : home, folder, id);
      expect(
        current.id === previous.id && current.subject === previous.subject,
      ).toBe(true);
    }
    // A persisted grant must not keep a revoked installation alive. Stop the
    // issuer after approval, revoke through the console, then allow the website
    // to complete its normal exchange with the replacement issuer.
    const pending = await browser.newContext();
    const active = await browser.newContext();
    try {
      // Keep an existing site session separate from the pending exchange.
      const signedIn = await active.newPage();
      await signedIn.goto(reading.origin);
      expect(await runtime.signIn(signedIn, margin)).toBe("signed_in");
      await expect(signedIn.getByRole("listitem")).toHaveCount(4);
      const blocked = await pending.newPage();
      await blocked.goto(reading.origin);
      let revoked = false;
      await pauseOnReturn(blocked, issuer.origin, async () => {
        await issuer.stop();
        await page.goto("/console");
        await page.getByRole("button", { name: /runtime.*Reader/i }).click();
        await button(page, "Revoke Notebook").click();
        await button(page, "Confirm revocation").click();
        await expect(page.getByText("Runtime revoked.")).toBeVisible();
        revoked = true;
        issuer = await startIssuer();
        expect(await publicKeys(request, issuer.origin)).toEqual(rotated);
      });
      await expect(runtime.signIn(blocked, margin)).rejects.toThrow(
        "Site sign-in failed",
      );
      expect(revoked).toBe(true);
      expect((await blocked.goto(reading.origin + "/workspace")).status()).toBe(
        403,
      );
      // Revocation stops future proofs. Margin controls its own session.
      await signedIn.reload();
      await expect(signedIn.getByRole("listitem")).toHaveCount(4);
      await button(signedIn, "Sign out").click();
      await expect(signedIn).toHaveURL(reading.origin + "/");
      expect(await runtime.signIn(signedIn, margin)).toBe("denied");
      expect(
        (await signedIn.goto(reading.origin + "/workspace")).status(),
      ).toBe(403);
    } finally {
      await Promise.all([active.close(), pending.close()]);
    }
    await page.goto("/websites");
    await page.getByRole("button", { name: /Fieldnotes/ }).click();
    await button(page, "Disable website").click();
    await button(page, "Confirm disable").click();
    await expect(
      page.getByText(/Website disabled\. New sign-ins/),
    ).toBeVisible();
    expect(await registeredCallback(journal)).toBeNull();
    expect(await registeredCallback(margin)).toBe(marginCallback);
    if (host === "codex")
      await checkIdentityOnly(secondHome, second.installation, journal, margin);
    if (python)
      await visitSecond(secondHome, second.installation, "margin", margin, 4);
    else await visit(browser, second.runtime, margin, reading.origin, 4);
    await human.reload();
    await expect(human.getByRole("listitem")).toHaveCount(0);
  } finally {
    await personal?.close();
    await notes?.stop();
    await reading?.stop();
    await issuer?.stop();
    if (margin)
      await db.transaction((sql) =>
        sql.query(
          "DELETE FROM workspaces WHERE id=(SELECT workspace_id FROM development_sites WHERE id=$1)",
          [margin],
        ),
      );
    await db.close();
    await rm(home, { recursive: true, force: true });
  }
});
