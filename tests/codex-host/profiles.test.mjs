import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const id = randomUUID();
const print = (args, changes = {}) =>
  JSON.parse(
    execFileSync(process.execPath, ["scripts/mcp-config.mjs", ...args], {
      env: {
        AGENT_INSTALLATION: id,
        AGENT_PILOT_ORIGIN: "https://console.example.org",
        AGENT_PILOT_ISSUER: "https://id.example.org",
        AGENT_TEST_DB: "1",
        UNRELATED: "never copy host environment",
        ...changes,
      },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );

test("MCP host profiles select a single installation and only the identity tools", () => {
  for (const name of ["claude", "opencode", "opencode-v2", "openclaw"]) {
    const profile = print([name]);
    const item = (
      name === "claude"
        ? profile.mcpServers
        : name === "opencode"
          ? profile.mcp
          : profile.mcp.servers
    ).agent_local;
    const command = Array.isArray(item.command)
      ? item.command
      : [item.command, ...item.args];
    assert.equal(command.length, 2);
    assert.ok(command[0].endsWith("/packages/python-runtime/.venv/bin/python"));
    assert.ok(command[1].endsWith("/packages/python-runtime/server.py"));
    assert.deepEqual(item.env ?? item.environment, {
      AGENT_INSTALLATION: id,
      AGENT_PILOT_ORIGIN: "https://console.example.org",
      AGENT_PILOT_ISSUER: "https://id.example.org",
    });
    assert.doesNotMatch(
      JSON.stringify(profile),
      /installation\.json|AGENT_TEST|never copy|--examples/,
    );
  }
});
test("Hosted discovery without a key and workspace actions both require explicit configuration", () => {
  const settings = print(["claude", "--workspace"], {
    AGENT_INSTALLATION: undefined,
  }).mcpServers.agent_local;
  assert.equal(settings.args.at(-1), "--workspace");
  assert.ok(!Object.hasOwn(settings.env, "AGENT_INSTALLATION"));
  assert.throws(() =>
    print(["claude"], {
      AGENT_INSTALLATION: undefined,
      AGENT_PILOT_ISSUER: undefined,
      AGENT_PILOT_ORIGIN: undefined,
    }),
  );
});

test("Invalid clients, origin pairs and installation selectors emit no profile", () => {
  for (const [args, changes] of [
    [["other"], {}],
    [["claude", "--examples"], {}],
    [["opencode"], { AGENT_INSTALLATION: "invalid" }],
    [["openclaw"], { AGENT_PILOT_ISSUER: "http://id.example.org" }],
  ])
    assert.throws(
      () => print(args, changes),
      (e) => e.status !== 0 && e.stdout === "",
    );
});
