import { developmentIssuer } from "@agent/identity/development";
import { test, expect } from "@playwright/test";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { Registry } from "@agent/registry";
import { createOperator } from "./operator-helper.ts";
import { pairPython } from "./python-client.mjs";
import { withHost as withCodex } from "./codex-host/host.mjs";
import { withPython, verifyStandalone } from "./consumers/workspace.mjs";
const withHost =
  process.env.AGENT_MCP_HOST === "python" ? withPython : withCodex;
import { pairReaderInstallation, pairForWebsite } from "./pair-website.mjs";
import { restartExample } from "./restart-example.mjs";
import { verifyWebsite } from "../scripts/verify-website.mjs";
const run = promisify(execFile);

test("Fresh Next app installs, gates membership, remembers preferences and terminates access", async ({
  page,
  browser,
}) => {
  test.setTimeout(240000);
  const dir = await mkdtemp(join(tmpdir(), "agent-next-"));
  const db = new Registry(resolve(".local/registry/socket"), "agent_test");
  const origin = "http://127.0.0.96:4396",
    callback = origin + "/auth/agent/callback";
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NEXT_TELEMETRY_DISABLED: "1",
    AGENT_CALLBACK: callback,
  };
  const command = async (...args) =>
    (
      await run(process.execPath, args, { cwd: dir, env, timeout: 145000 })
    ).stdout.trim();
  const cli = resolve("scripts/setup-website.mjs");
  const button = (name) => page.getByRole("button", { name, exact: true });
  let issuer, site, id;
  try {
    await mkdir(join(dir, "app"));
    const write = (path, content) => writeFile(join(dir, path), content);
    await write(
      "package.json",
      JSON.stringify({
        name: "separate-app",
        private: true,
        dependencies: {
          next: "16.5.1",
          react: "19.3.1",
          "react-dom": "19.3.1",
        },
        scripts: { postinstall: "exit 1" },
      }),
    );
    await write(
      "app/layout.jsx",
      'export default function Layout({children}){return <html lang="en"><body>{children}</body></html>}',
    );
    await write(
      "app/page.jsx",
      '"use client";\nexport default function Home(){return <main><a href="/personal">Personal sign-in</a>{/* continue-with-agent */}</main>}',
    );
    expect(await command(cli)).toContain("Next.js App Router");
    const archive = resolve(".local/sdk/create-agent-auth-0.3.1.tgz");
    const install = async (option) =>
      JSON.parse(
        (
          await run(
            "npm",
            [
              "exec",
              "--ignore-scripts",
              "--yes",
              "--package=" + archive,
              "--",
              "create-agent-auth",
              option,
            ],
            { cwd: dir, env, timeout: 145000 },
          )
        ).stdout,
      );
    const preview = await install("--plan");
    expect(preview).toMatchObject({
      status: "planned",
      sdkReady: true,
      registration: "owner_required",
    });
    expect(await readFile(join(dir, "app/page.jsx"), "utf8")).not.toContain(
      "ContinueWithAgent",
    );
    expect(await install("--apply")).toMatchObject({
      status: "installed",
      verification: "not_run",
    });
    const installed = await readFile(join(dir, "app/page.jsx"), "utf8");
    expect((await install("--apply")).status).toBe("unchanged");
    expect(await readFile(join(dir, "app/page.jsx"), "utf8")).toBe(installed);
    const manifest = JSON.parse(
      await readFile(join(dir, "package.json"), "utf8"),
    );
    expect(manifest.dependencies["@agent/identity"]).toBe(
      "file:agent-sdk/agent-identity-0.1.0.tgz",
    );
    console.log(
      "Independent app · installed both SDKs and preserved the page on rerun",
    );
    const next = join(dir, "node_modules/next/dist/bin/next");
    await command(next, "build", "--webpack");
    console.log("Independent app · production build passed");
    page.setDefaultTimeout(10000);
    console.log("Independent app · creating operator");
    await createOperator(page);
    await page.goto("/websites");
    await page.getByLabel("Application name").fill("Atlas");
    await page.getByLabel("Callback URL").fill(callback);
    await button("Register application").click();
    id = await page
      .locator(".ws-line")
      .filter({ has: button("Copy client ID") })
      .locator("code")
      .innerText();
    console.log("Independent app · registering server key");
    env.AGENT_CLIENT_ID = id;
    const publicCode = await command(
      "node_modules/@agent/identity/client-setup.mjs",
      id,
      callback,
    );
    page.setDefaultTimeout(12000);
    await page.getByText("Use a shared provider", { exact: true }).click();
    await page.getByLabel("Public setup code").fill(publicCode);
    await button("Connect website").click();
    await expect(
      page.getByRole("link", { name: "Pair a runtime" }),
    ).toBeVisible();
    console.log("Independent app · pairing two installations");
    const { runtime, installation } = await pairForWebsite(
      page,
      dir,
      /Atlas · 127/,
    );
    const pythonHome = await mkdtemp(join(dir, "python-"));
    const other = await pairReaderInstallation(
      page,
      pythonHome,
      /Atlas · 127/,
      "Desk",
      pairPython,
    );
    issuer = await restartExample("scripts/issuer-dev.mjs", null, dir);
    site = spawn(
      process.execPath,
      [next, "start", "--hostname", "127.0.0.96", "--port", "4396"],
      { env, cwd: dir, stdio: "ignore" },
    );
    await expect
      .poll(
        async () =>
          fetch(origin).then(
            (r) => r.status,
            () => 0,
          ),
        { timeout: 20000 },
      )
      .toBe(200);
    console.log("Independent app · routing through generated website");
    const tab = await browser.newPage();
    try {
      tab.setDefaultTimeout(12000);
      await tab.goto(origin);
      await expect(
        tab.getByRole("link", { name: "Personal sign-in" }),
      ).toHaveAttribute("href", "/personal");
      await expect(
        tab.getByRole("link", { name: "Continue with Agent" }),
      ).toHaveCount(1);
      expect((await tab.request.get(callback)).status()).toBe(403);
      expect(await runtime.signIn(tab, id)).toBe("pending");
      expect((await tab.request.get(origin + "/workspace")).status()).toBe(403);
      const reference = await tab.locator("[data-agent-review]").innerText();
      expect(reference).toMatch(/^[0-9A-F]{12}$/);
      const members = (...args) => command("app/_agent/members.mjs", ...args);
      const rows = await members("list");
      const account = rows.split(" ")[0];
      expect(rows).toContain(account + " review " + reference);
      await withHost(
        { home: pythonHome, id: other.installation, workspace: true },
        async (_tools, call) => {
          const pending = await call("agent_sign_in", { site: id });
          expect(pending.status).toBe("pending");
          expect(pending.reviewCode).toMatch(/^[A-F0-9]{12}$/);
          expect(await members("list")).toContain(
            account + " review " + pending.reviewCode,
          );
          expect(await call("workspace_layout", { site: id })).toEqual({
            status: "unavailable",
          });
          expect(await call("agent_sign_out")).toEqual({ status: "closed" });
        },
      );
      const standalone = () =>
        verifyStandalone(pythonHome, other.installation, id, callback);
      const waiting = await standalone();
      expect(waiting).toEqual({
        status: "pending",
        visits: 0,
        logout: 0,
        returningAccount: false,
        reviewCode: expect.stringMatching(/^[A-F0-9]{12}$/),
      });
      expect(await members("list")).toContain(
        account + " review " + waiting.reviewCode,
      );
      const firstCheck = await verifyWebsite({
        id,
        callback,
        installation,
        directory: dir,
      });
      expect(firstCheck.status).toBe("pending");
      expect(firstCheck.reviewCode).toMatch(/^[A-F0-9]{12}$/);
      expect(await members("list")).toContain(
        account + " review " + firstCheck.reviewCode,
      );
      console.log("Independent app · pending account denied access");
      await members("approve", account);
      await tab.goto(origin);
      expect(await runtime.signIn(tab, id)).toBe("signed_in");
      const submitted = tab.waitForResponse(
        (response) =>
          response.url() === origin + "/workspace?layout=compact" &&
          response.request().method() === "POST",
      );
      await tab.getByRole("button", { name: "Use compact layout" }).click();
      const result = await submitted;
      expect(result.request().headers().origin).toBe(origin);
      expect(result.status()).toBe(303);
      await expect(tab.locator("[data-agent-layout]")).toHaveText("compact");
      expect(
        (
          await tab.request.post(origin + "/workspace?layout=comfortable", {
            headers: { Origin: "https://other.example.org" },
          })
        ).status(),
      ).toBe(403);
      const report = await verifyWebsite({
        id,
        callback,
        installation,
        directory: dir,
      });
      expect(report).toEqual({
        status: "verified",
        visits: 2,
        logout: 2,
        returningAccount: true,
      });
      expect(await standalone()).toEqual(report);
      console.log(
        "Independent app · Node and standalone Python verification",
        JSON.stringify(report),
      );
      expect(await members("list")).toBe(account + " active");
      await withHost(
        { home: pythonHome, id: other.installation, workspace: true },
        async (_tools, call) => {
          const target = { site: id };
          const ready = { status: "ready", identity: "selected" };
          expect(await call("agent_status", target)).toEqual(ready);
          expect(await call("workspace_layout", target)).toEqual({
            status: "unavailable",
          });
          expect(await call("agent_sign_in", target)).toEqual({
            status: "signed_in",
          });
          expect(await call("agent_status", target)).toEqual({
            status: "busy",
          });
          expect(await call("workspace_layout", { site: "another" })).toEqual({
            status: "unavailable",
          });
          expect(await call("workspace_layout", target)).toEqual({
            status: "verified",
            layout: "compact",
          });
          expect(
            await call("workspace_set_layout", {
              ...target,
              layout: "comfortable",
            }),
          ).toEqual({ status: "verified", layout: "comfortable" });
          expect(await call("agent_sign_out")).toEqual({
            status: "signed_out",
          });
          expect(await call("agent_status", target)).toEqual(ready);
          expect(await call("agent_sign_in", target)).toEqual({
            status: "signed_in",
          });
          expect(await call("workspace_layout", target)).toEqual({
            status: "verified",
            layout: "comfortable",
          });
          await members("requester", account);
          const beforeReview = await members("report");
          const proposed = await call("workspace_set_layout", {
            ...target,
            layout: "compact",
          });
          expect(proposed).toEqual({
            status: "approval_required",
            layout: "comfortable",
            requested: "compact",
            request: expect.stringMatching(/^[a-f0-9-]{36}$/),
          });
          expect(await call("workspace_layout", target)).toEqual(proposed);
          expect(JSON.parse(await members("requests"))).toEqual([
            {
              id: proposed.request,
              account,
              layout: "compact",
              expires: expect.any(String),
            },
          ]);
          expect(
            JSON.parse(await members("deny", account, proposed.request)),
          ).toEqual({ status: "denied" });
          expect(await call("workspace_layout", target)).toEqual({
            status: "verified",
            layout: "comfortable",
          });
          expect(await members("report")).toBe(beforeReview);
          await members("approve", account);
          expect(await call("agent_sign_out")).toEqual({
            status: "signed_out",
          });
        },
      );
      console.log(
        withHost === withCodex ? "Codex" : "Python",
        "· scoped MCP task and fresh-browser readback passed",
      );
      const usage = JSON.parse(await members("report"));
      expect(usage).toMatchObject({ client: id, active: 1, blocked: 0 });
      expect(usage.writes).toBeGreaterThan(0);
      expect(
        JSON.parse(await members("limits", account, "2", String(usage.writes))),
      ).toEqual({ perMinute: 2, perMonth: usage.writes });
      const denied = await tab.request.post(
        origin + "/workspace?layout=compact",
        { headers: { Origin: origin } },
      );
      expect(denied.status()).toBe(429);
      expect(Number(denied.headers()["retry-after"])).toBeGreaterThan(0);
      expect(JSON.parse(await members("report"))).toEqual({
        ...usage,
        blocked: 1,
      });
      expect(
        JSON.parse(await members("estimate", usage.month, "INR", "7")),
      ).toMatchObject({
        charged: false,
        estimatedMinor: String(usage.writes * 7),
      });
      await members("limits", account, "30", "off");
      await members("viewer", account);
      expect(JSON.parse(await members("usage"))).toMatchObject({
        viewers: 1,
        editors: 0,
        sessions: 1,
      });
      await tab.reload();
      await expect(tab.getByText("Read-only access")).toBeVisible();
      await expect(
        tab.getByRole("button", { name: /Use .* layout/ }),
      ).toHaveCount(0);
      expect(
        (
          await tab.request.post(origin + "/workspace?layout=compact", {
            headers: { Origin: origin },
          })
        ).status(),
      ).toBe(403);
      await tab.reload();
      await expect(tab.locator("[data-agent-layout]")).toHaveText(
        "comfortable",
      );
      const log = await members("history", account);
      expect(log).toContain("layout-changed");
      expect(log).toContain("viewer");
      expect(log).not.toContain(account);
      await members("end-sessions", account);
      expect((await tab.reload()).status()).toBe(403);
      expect(await members("list")).toBe(account + " viewer");
      await tab.goto(origin);
      expect(await runtime.signIn(tab, id)).toBe("signed_in");
      await expect(tab.getByText("Read-only access")).toBeVisible();
      await members("revoke", account);
      expect((await tab.reload()).status()).toBe(403);
      await members("approve", account);
      expect((await tab.reload()).status()).toBe(403);
      await tab.goto(origin);
      expect(await runtime.signIn(tab, id)).toBe("signed_in");
      await expect(tab.locator("[data-agent-layout]")).toHaveText(
        "comfortable",
      );
      const traffic = async (op) => JSON.parse(await members("traffic", op));
      expect(await traffic("drain")).toMatchObject({
        mode: "draining",
        sessions: 1,
        callback,
      });
      expect(
        (
          await tab.request.get(origin + "/auth/agent/start", {
            maxRedirects: 0,
          })
        ).status(),
      ).toBe(503);
      expect((await tab.reload()).status()).toBe(200);
      const sessions = JSON.parse(await members("sessions", account));
      expect(sessions).toHaveLength(1);
      expect(
        JSON.parse(
          await members("end-session", account, sessions[0].reference),
        ),
      ).toEqual({ ended: true });
      expect((await tab.reload()).status()).toBe(403);
      expect(JSON.parse(await members("sessions", account))).toEqual([]);
      expect((await traffic("resume")).mode).toBe("open");
      await tab.goto(origin);
      expect(await runtime.signIn(tab, id)).toBe("signed_in");
      await expect(tab.locator("[data-agent-account]")).toHaveText(account);
      const cutover = async (action, expectedCallback = callback) =>
        JSON.parse(
          await members("cutover", action, developmentIssuer, expectedCallback),
        );
      await expect(cutover("drain", callback + "/wrong")).rejects.toMatchObject(
        { code: 2 },
      );
      expect((await traffic("status")).mode).toBe("open");
      expect((await cutover("drain")).mode).toBe("draining");
      expect(await cutover("pause")).toMatchObject({
        mode: "paused",
        attempts: 0,
        sessions: 0,
        invitations: 0,
      });
      expect((await cutover("check-paused")).pausedAndClear).toBe(true);
      expect(await traffic("check-paused")).toEqual({
        mode: "paused",
        pausedAndClear: true,
      });
      expect((await tab.reload()).status()).toBe(403);
      await tab.goto(origin);
      await expect(
        tab.getByRole("link", { name: "Personal sign-in" }),
      ).toHaveAttribute("href", "/personal");
      expect((await cutover("resume")).mode).toBe("open");
      expect(await runtime.signIn(tab, id)).toBe("signed_in");
      await expect(tab.locator("[data-agent-account]")).toHaveText(account);
      await members("requester", account);
      expect(await members("list")).toBe(account + " requester");
      await tab.reload();
      await expect(
        tab.getByText("Changes require owner approval."),
      ).toBeVisible();
      const beforeApproval = JSON.parse(await members("report"));
      const request = tab.getByRole("button", {
        name: "Request compact layout",
      });
      await request.click();
      const pending = tab.locator("[data-agent-request]");
      await expect(pending).toHaveAttribute("data-agent-change", "compact");
      const requestId = await pending.getAttribute("data-agent-request");
      expect(JSON.parse(await members("usage"))).toMatchObject({
        requesters: 1,
        requests: 1,
        viewers: 0,
        editors: 0,
      });
      await expect(tab.locator("[data-agent-layout]")).toHaveText(
        "comfortable",
      );
      expect(JSON.parse(await members("report"))).toEqual(beforeApproval);
      expect(JSON.parse(await members("accept", account, requestId))).toEqual({
        status: "saved",
      });
      await tab.reload();
      await expect(tab.locator("[data-agent-layout]")).toHaveText("compact");
      expect(JSON.parse(await members("report"))).toEqual({
        ...beforeApproval,
        writes: beforeApproval.writes + 1,
      });
      expect(JSON.parse(await members("requests"))).toEqual([]);
      await tab
        .getByRole("button", { name: "Request comfortable layout" })
        .click();
      await expect(pending).toHaveAttribute("data-agent-change", "comfortable");
      await tab.getByRole("button", { name: "Sign out" }).click();
      await expect(tab).toHaveURL(origin + "/");
      expect(JSON.parse(await members("requests"))).toEqual([]);
      console.log(
        "Independent app · owner rejection, approval, write count and cancellation on logout passed",
      );
    } finally {
      await tab.close();
    }
  } finally {
    if (site && site.exitCode === null && site.signalCode === null) {
      const exit = once(site, "exit");
      site.kill("SIGTERM");
      await exit;
    }
    await issuer?.stop();
    if (id)
      await db.transaction((sql) =>
        sql.query(
          "DELETE FROM workspaces WHERE id=(SELECT workspace_id FROM development_sites WHERE id=$1)",
          [id],
        ),
      );
    await db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
