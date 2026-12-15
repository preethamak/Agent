import assert from "node:assert/strict";
import test from "node:test";
import { chmod, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { privateFile, runtimeConfig } from "../apps/issuer/node-pilot.mjs";

const settings = {
  AGENT_PILOT_ORIGIN: "https://console.pilot.example",
  AGENT_PILOT_ISSUER: "https://id.pilot.example",
  AGENT_ISSUER_FILE: "/run/issuer.json",
  AGENT_TLS_KEY: "/run/key.pem",
  AGENT_TLS_CERT: "/run/cert.pem",
  PGHOST: "db.pilot.example",
  PGUSER: "pilot",
  PGPASSWORD: "synthetic-test-only",
  PGDATABASE: "test_registry",
};
test("Node pilot requires its own origin, TLS files and explicit PostgreSQL connection", () => {
  const config = runtimeConfig(settings);
  assert.equal(config.issuer, settings.AGENT_PILOT_ISSUER);
  assert.equal(config.database.port, 5432);
  assert.equal(
    runtimeConfig({ ...settings, PGPORT: "6432" }).database.port,
    6432,
  );
  for (const key of Object.keys(settings)) {
    assert.throws(() => runtimeConfig({ ...settings, [key]: undefined }));
  }
  for (const change of [
    { AGENT_PILOT_ORIGIN: settings.AGENT_PILOT_ISSUER },
    { AGENT_PILOT_ISSUER: "http://id.pilot.example" },
    { AGENT_TLS_KEY: "./local.key" },
    { AGENT_ISSUER_FILE: "issuer.json" },
    { PGHOST: "/tmp/registry" },
    { PGPORT: "0" },
    { PGPORT: "70000" },
    { PGPORT: "abc" },
  ])
    assert.throws(() => runtimeConfig({ ...settings, ...change }));
});
test("Node pilot only loads private files owned by the service account", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "node-issuer-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "plan");
  await writeFile(file, "test fixture", { mode: 0o600 });
  assert.equal(await privateFile(file), "test fixture");
  await symlink(file, join(dir, "link"));
  await assert.rejects(privateFile(join(dir, "link")));
  await assert.rejects(privateFile(dir));
  await chmod(file, 0o640);
  await assert.rejects(privateFile(file), /owner-only/);
});
test("Incomplete issuer configuration fails before listening and reports only a startup stage", () => {
  const result = spawnSync(process.execPath, ["apps/issuer/node-pilot.mjs"], {
    env: { ...settings, PGDATABASE: "" },
    encoding: "utf8",
    timeout: 5000,
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.equal(
    result.stderr.trim(),
    "Issuer startup failed during configuration",
  );
});
