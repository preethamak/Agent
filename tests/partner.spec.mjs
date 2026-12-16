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
import { registeredCallback } from "../packages/runtime/local.mjs";

test("An exact partner host proves DNS and its key before a real HTTPS return", async ({
  page,
}) => {
  test.setTimeout(120000);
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
    await button("Disable website").click();
    await button("Confirm disable").click();
    await expect(
      page.getByText(/Website disabled\. New sign-ins/),
    ).toBeVisible();
    expect(await registeredCallback(id)).toBeNull();
  } finally {
    await browser?.close();
    await website?.stop();
    await issuer?.stop();
  }
});
