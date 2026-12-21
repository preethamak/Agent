import { test, expect } from "@playwright/test";
import { approveReader } from "./pair-website.mjs";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdir, writeFile, access, readFile, lstat } from "node:fs/promises";
import { join } from "node:path";

import { bindingBytes } from "../packages/identity/site-key.ts";

test("attended disposable hosted website registration", async ({
  page,
  request,
  browser,
}) => {
  test.skip(
    process.env.AGENT_HOSTED_PILOT !== "1",
    "Explicit hosted opt-in required",
  );
  // A real website owner controls visitor access in a different browser.
  // This mode never enrolls or restores the publisher or touches its domain.
  const externalId = process.env.AGENT_HOSTED_OWNER_CLIENT;
  if (
    externalId !== undefined &&
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(externalId)
  )
    throw new Error("Invalid owner-managed client");
  const invite = process.env.AGENT_PILOT_INVITATION;
  const resume = process.env.AGENT_HOSTED_RESUME === "1";
  if (!resume && invite && !/^[a-f0-9]{64}$/.test(invite))
    throw new Error("Malformed beta invitation");
  const dir = process.env.AGENT_HOSTED_CHECKPOINT;
  if (!dir || !dir.startsWith("/"))
    throw new Error("Absolute private checkpoint directory required");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const folder = await lstat(dir);
  if (
    !folder.isDirectory() ||
    folder.mode & 0o077 ||
    folder.uid !== process.getuid()
  )
    throw new Error("Use an owner-only checkpoint directory");
  if (externalId && !resume) {
    const prior = await lstat(join(dir, "visitor-passkey.json")).catch(
      (error) => {
        if (error.code !== "ENOENT") throw error;
        return null;
      },
    );
    if (prior) throw new Error("Existing visitor checkpoint. Use resume mode.");
  }
  const callback = "https://agent-pilot.abscissa.dev/auth/agent/callback";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const line = (name) =>
    page
      .locator(".ws-line")
      .filter({ has: button("Copy " + name) })
      .locator("code");
  const discovery = await request.get(
    "https://agent-issuer.vercel.app/.well-known/openid-configuration",
  );
  expect(discovery.ok()).toBeTruthy();
  expect((await discovery.json()).issuer).toBe(
    "https://agent-issuer.vercel.app",
  );
  const registerOperator = async (operatorPage, label, filename) => {
    const session = await operatorPage.context().newCDPSession(operatorPage);
    await session.send("WebAuthn.enable");
    const { authenticatorId } = await session.send(
      "WebAuthn.addVirtualAuthenticator",
      {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      },
    );
    await operatorPage.goto("https://agent-wine-ten-57.vercel.app/console");
    await operatorPage
      .getByRole("button", {
        name: /^(Create a free account|Create operator account)$/,
      })
      .click();
    await operatorPage.getByLabel("Display name").fill(label);
    const field = operatorPage.getByLabel("Private beta invitation");
    if (await field.isVisible()) {
      if (!invite) throw new Error("Enrollment is still invite-only");
      await field.fill(invite);
    }
    await operatorPage.getByRole("button", { name: "Create passkey" }).click();
    await expect(
      operatorPage.getByRole("heading", { name: "Agents", exact: true }),
    ).toBeVisible({ timeout: 30000 });
    const credentials = await session.send("WebAuthn.getCredentials", {
      authenticatorId,
    });
    expect(credentials.credentials).toHaveLength(1);
    await writeFile(
      join(dir, filename),
      JSON.stringify(credentials.credentials),
      { mode: 0o600, flag: "wx" },
    );
  };
  const restoreOperator = async (operatorPage, filename) => {
    const session = await operatorPage.context().newCDPSession(operatorPage);
    await session.send("WebAuthn.enable");
    const { authenticatorId } = await session.send(
      "WebAuthn.addVirtualAuthenticator",
      {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      },
    );
    const credentials = JSON.parse(await readFile(join(dir, filename), "utf8"));
    for (const credential of credentials)
      await session.send("WebAuthn.addCredential", {
        authenticatorId,
        credential,
      });
    await operatorPage.goto("https://agent-wine-ten-57.vercel.app/console");
    await operatorPage
      .getByRole("button", { name: "Sign in with passkey" })
      .click();
    try {
      await expect(
        operatorPage.getByRole("heading", { name: "Agents", exact: true }),
      ).toBeVisible({ timeout: 30000 });
    } finally {
      const updated = await session.send("WebAuthn.getCredentials", {
        authenticatorId,
      });
      await writeFile(
        join(dir, filename),
        JSON.stringify(updated.credentials),
        { mode: 0o600 },
      );
    }
  };
  let id;
  if (externalId) {
    id = externalId;
  } else if (resume) {
    await restoreOperator(page, "publisher-passkey.json");
    id = JSON.parse(await readFile(join(dir, "challenge.json"), "utf8")).id;
  } else {
    await registerOperator(
      page,
      "Hosted pilot synthetic publisher",
      "publisher-passkey.json",
    );
    await page.goto("/websites");
    await page.getByLabel("Application name").fill("Abscissa isolated pilot");
    await page.getByLabel("Callback URL").fill(callback);
    await button("Register application").click();
    await expect(line("TXT record name")).toHaveText(
      "_agent.agent-pilot.abscissa.dev",
    );
    id = await line("client ID").innerText();
    const value = await line("TXT value").innerText();
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
    });
    const key = publicKey
      .export({ format: "der", type: "spki" })
      .toString("base64url");
    const signature = sign("sha256", bindingBytes(id, callback, key), {
      key: privateKey,
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");
    await writeFile(
      join(dir, "client.pkcs8"),
      privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
      { mode: 0o600, flag: "wx" },
    );
    await writeFile(
      join(dir, "challenge.json"),
      JSON.stringify({ id, name: "_agent.agent-pilot.abscissa.dev", value }),
      { mode: 0o600, flag: "wx" },
    );
    console.log("HOSTED_CHALLENGE_READY");
    await expect
      .poll(
        async () => {
          try {
            await access(join(dir, "dns-ready"));
            return true;
          } catch {
            return false;
          }
        },
        { timeout: 600000, intervals: [3000] },
      )
      .toBe(true);
    await button("Check DNS").click();
    await expect(
      page.getByRole("heading", { name: "Domain verified" }),
    ).toBeVisible({ timeout: 30000 });
    await page
      .getByLabel("Public setup code")
      .fill("site-v1." + key + "." + signature);
    await button("Connect website").click();
    await expect(
      page.getByRole("link", { name: "Pair a runtime" }),
    ).toBeVisible({ timeout: 20000 });
    await writeFile(join(dir, "registered"), "verified\n", {
      mode: 0o600,
      flag: "wx",
    });
    console.log("HOSTED_WEBSITE_REGISTERED");
  }
  if (!externalId) {
    // This stage deliberately waits for the isolated site's deployment, not production.
    await expect
      .poll(
        async () => {
          try {
            await access(join(dir, "site-ready"));
            return true;
          } catch {
            return false;
          }
        },
        { timeout: 600000, intervals: [3000] },
      )
      .toBe(true);
  }
  const pilot = await request.get("https://agent-pilot.abscissa.dev/");
  expect(pilot.ok()).toBeTruthy();
  if (!externalId) {
    await page.goto("/websites");
    if (await button("Open visitor access").isVisible())
      await button("Open visitor access").click();
    await expect(button("Close visitor access")).toBeVisible();
  }
  const host = "agent-pilot.abscissa.dev";
  const visitorContext = await browser.newContext({
    baseURL: "https://agent-wine-ten-57.vercel.app",
  });
  const visitor = await visitorContext.newPage();
  const vb = (name) => visitor.getByRole("button", { name, exact: true });
  if (resume) await restoreOperator(visitor, "visitor-passkey.json");
  else
    await registerOperator(
      visitor,
      "Hosted pilot synthetic visitor",
      "visitor-passkey.json",
    );
  console.log("VISITOR_OPERATOR_READY");
  if (externalId) {
    const initial = await visitor.request.get("/api/visitors?host=" + host);
    expect(initial.status()).toBe(404);
    // Only open public discovery after the independent visitor is ready.
    const registered = await visitor.request.get(
      "https://agent-issuer.vercel.app/development/clients/" + externalId,
    );
    expect(registered.ok()).toBeTruthy();
    expect(await registered.json()).toMatchObject({ id: externalId, callback });
    console.log("AWAIT_OWNER_OPEN");
    await expect
      .poll(
        async () => {
          const response = await visitor.request.get(
            "/api/visitors?host=" + host,
          );
          return response.status();
        },
        { timeout: 180000, intervals: [5000] },
      )
      .toBe(200);
  }
  const listing = await visitor.request.get("/api/visitors?host=" + host);
  expect(await listing.json()).toEqual({ id, host });
  await visitor.goto("/console?visit=" + host);
  await expect(
    visitor.getByRole("heading", { name: "Choose an agent" }),
  ).toBeVisible();
  if (!(await vb("Pair runtime for Reader").isVisible())) {
    await vb("Create agent").click();
    await visitor.getByLabel("Agent name").fill("Reader");
    await visitor
      .getByRole("dialog")
      .getByRole("button", { name: "Create agent" })
      .click();
  }
  await vb("Pair runtime for Reader").click();
  await visitor.getByLabel("Runtime name").fill("Hosted test runtime");
  await vb("Create pairing request").click();
  const panel = visitor.getByRole("dialog");
  try {
    await expect(panel.locator('code[aria-label="request ID"]')).toBeVisible({
      timeout: 15000,
    });
  } catch (e) {
    console.log(
      "PAIRING_ERROR",
      (await panel.getByRole("alert").allTextContents()).map((t) =>
        t.slice(0, 150),
      ),
    );
    throw e;
  }
  console.log("PAIRING_REQUEST_READY");
  const guest = await approveReader(visitor, join(dir, "visitor-runtime"));
  const visit = async () => {
    const ctx = await browser.newContext();
    const tab = await ctx.newPage();
    await tab.goto("https://" + host + "/");
    return { ctx, tab, status: await guest.runtime.signIn(tab, host) };
  };
  const first = await visit();
  expect(first.status).toBe("signed_in");
  await expect(first.tab.getByRole("status")).toHaveText("0 saved");
  const save = first.tab.getByRole("button", { name: /^Save / }).first();
  const label = await save.getAttribute("aria-label");
  expect(label).toMatch(/^Save .+/);
  await save.click();
  await expect(first.tab.getByRole("status")).toHaveText("1 saved");
  await first.tab.getByRole("button", { name: "Sign out" }).click();
  await first.ctx.close();
  const returned = await visit();
  expect(returned.status).toBe("signed_in");
  await expect(returned.tab.getByRole("status")).toHaveText("1 saved");
  await returned.tab
    .getByRole("button", {
      name: label.replace(/^Save /, "Remove "),
      exact: true,
    })
    .click();
  await expect(returned.tab.getByRole("status")).toHaveText("0 saved");
  await returned.tab.getByRole("button", { name: "Sign out" }).click();
  await returned.ctx.close();
  if (externalId) {
    console.log("AWAIT_OWNER_CLOSE");
    await expect
      .poll(
        async () => {
          const response = await visitor.request.get(
            "/api/visitors?host=" + host,
          );
          return response.status();
        },
        { timeout: 180000, intervals: [5000] },
      )
      .toBe(404);
  } else {
    await page.reload();
    await button("Close visitor access").click();
    await expect(button("Open visitor access")).toBeVisible();
  }
  expect(
    (await visitor.request.get("/api/visitors?host=" + host)).status(),
  ).toBe(404);
  const deniedContext = await browser.newContext();
  const deniedPage = await deniedContext.newPage();
  await deniedPage.goto("https://" + host + "/");
  expect(await guest.runtime.signIn(deniedPage, id)).toBe("denied");
  await deniedPage.goto("https://" + host + "/workspace");
  await expect(deniedPage).toHaveURL("https://" + host + "/account");
  await deniedContext.close();
  await visitorContext.close();
  console.log("HOSTED_AUTH_RETURN_REVOCATION_PASSED");
});
