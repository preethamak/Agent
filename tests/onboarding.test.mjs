import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { markdown, paths, tracks, steps } from "../apps/web/app/onboarding.ts";

function run(...args) {
  return spawnSync(process.execPath, ["scripts/onboarding.mjs", ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      AGENT_INSTALLATION: "private-installation-do-not-include",
      AGENT_PILOT_ISSUER: "https://private.example.invalid",
    },
  });
}
test("Offline guide and all focused variants use the same approved instructions", () => {
  const all = run();
  assert.equal(all.status, 0);
  assert.equal(all.stdout, markdown());
  assert.doesNotMatch(
    all.stdout,
    /private-installation|private\.example|\/workspaces\/Agent/,
  );
  for (const path of paths) {
    const plan = tracks[path];
    assert.ok(existsSync(plan.docs));
    assert.ok(all.stdout.includes("## " + plan.title));
    for (const choice of [undefined, ...plan.options]) {
      const output = run(path, ...(choice ? [choice.id] : []));
      assert.equal(output.status, 0, output.stderr);
      assert.equal(output.stdout, markdown(path, choice?.id));
      for (const other of plan.options)
        assert.equal(
          output.stdout.includes("#### " + other.name + "\n"),
          !choice || other === choice,
        );
      assert.equal(
        output.stdout.match(/\*\*Check\*\*/g)?.length,
        steps[path].length,
      );
      assert.match(output.stdout, /Owner action/);
      assert.match(output.stdout, /Completion report/);
    }
  }
});
test("Unknown and incompatible selections fail without falling through to another installation", () => {
  for (const args of [
    ["agent"],
    ["website", "codex"],
    ["trial", "java"],
    ["runtime", "claude", "extra"],
    ["__proto__"],
  ]) {
    const out = run(...args);
    assert.equal(out.status, 2);
    assert.equal(out.stdout, "");
    assert.match(out.stderr, /Usage/);
  }
});
test("Documented npm commands exist and the pilot stops at operator and membership boundaries", () => {
  const root = JSON.parse(readFileSync("package.json", "utf8")).scripts;
  const web = JSON.parse(readFileSync("apps/web/package.json", "utf8")).scripts;
  for (const [, script, workspace] of markdown().matchAll(
    /npm run (?:--silent )?([a-z:-]+)(?: -w (@[a-z/]+))?/g,
  )) {
    if (workspace) assert.equal(workspace, "@agent/web");
    assert.ok(Object.hasOwn(workspace ? web : root, script), script);
  }
  const trial = steps.trial;
  const server = trial.findIndex((s) =>
    s.commands?.includes("npm run margin --"),
  );
  assert.ok(server >= 0);
  assert.ok(!trial[server].commands.includes("margin:visit"));
  assert.ok(trial[server + 1].commands.includes("margin:visit"));
  assert.match(trial[server + 1].check, /Books 1 → 2/);
  const runtime = markdown("runtime");
  for (const literal of [
    "workspace_set_layout",
    "agent_status",
    "approval_required",
    "signed_in",
    "signed_out",
    "browser_unavailable",
    "eight fingerprint groups",
    "pending",
    "AGENT_PILOT_ORIGIN",
    "AGENT_PILOT_ISSUER",
  ])
    assert.ok(runtime.toLowerCase().includes(literal.toLowerCase()));
  const website = markdown("website");
  for (const value of [
    "/auth/agent/start",
    'data-agent-session="active"',
    'data-agent-session="pending"',
    "--apply",
    "verify-website.mjs",
    "PKCE S256",
    "issuer and subject",
    "Open visitor access",
  ])
    assert.ok(website.includes(value));
  assert.doesNotMatch(markdown("trial"), /Open visitor access|python:pair/);
});

test("interactive visitors can find the browser path without installing a runtime", () => {
  const guide = markdown("runtime");
  assert.match(guide, /Continue in this browser/);
  assert.match(guide, /Never approve your own access/);
  assert.match(markdown("website"), /--plan/);
  assert.doesNotMatch(markdown("trial"), /Continue in this browser/);
});

test("Generated website handoffs and SDK examples agree on interactive login expiry", () => {
  const guide = markdown("website");
  assert.match(guide, /ten minutes/);
  for (const source of [
    guide,
    ...["next", "website-packages"].map((name) =>
      readFileSync("docs/" + name + ".md", "utf8"),
    ),
  ])
    assert.doesNotMatch(source, /two[- ]minute|ttl=120|transaction\(\), 120/);
});

test("Standalone website and MCP setup do not require a source checkout", () => {
  const runtime = markdown("runtime");
  assert.match(runtime, /docs\/mcp-package\.md/);
  assert.match(runtime, /Browser sign-in needs no checkout/);
  assert.doesNotMatch(runtime, /request project access before/);
  assert.match(markdown("website"), /docs#next-installer/);
  assert.match(markdown("website"), /verify_website\.py/);
  assert.doesNotMatch(markdown("trial"), /docs\/mcp-package\.md/);
});
