import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { pilotOrigins } from "@agent/identity/development";

const pilot = pilotOrigins(
  process.env.AGENT_PILOT_ORIGIN,
  process.env.AGENT_PILOT_ISSUER,
);
const database = process.env.AGENT_PILOT_HYPERDRIVE;
const limit = 64 * 1024 * 1024;
const placeholder = "0".repeat(32);
if (pilot)
  assert.ok(
    database && /^[a-f0-9]{32}$/.test(database) && database !== placeholder,
  );
else assert.equal(database, undefined);

const apps = process.argv[2] === "--console" ? ["web"] : ["issuer", "web"];
for (const app of apps) {
  const dir = join("apps", app, ".cloudflare/output/v1/workers/default");
  const config = JSON.parse(
    readFileSync(join(dir, "worker.config.json"), "utf8"),
  );
  assert.equal(config.workersDev, false);
  assert.equal(config.previewUrls, false);
  assert.equal(config.observability.redactQueryString, true);
  const origin = app === "web" ? pilot?.consoleOrigin : pilot?.issuer;
  const domains = (config.domains ?? []).map((d) =>
    typeof d === "string" ? d : d.hostname,
  );
  assert.deepEqual(domains, origin ? [new URL(origin).hostname] : []);
  const env = config.env;
  assert.equal(env.REGISTRY.type, "hyperdrive");
  assert.ok(
    env.REGISTRY.id === (database ?? placeholder),
    "Wrong database binding",
  );
  if (app === "web") {
    assert.equal(env.OPERATOR_ORIGIN.value, origin ?? "http://localhost:3210");
    assert.equal(env.PILOT_ISSUER.value, pilot?.issuer ?? "");
    assert.equal(env.ASSETS.type, "assets");
    assert.ok(!env.STORAGE_KEY && !env.SIGNING_SCHEDULE);
    assert.ok(config.assets.runWorkerFirst.includes("/*"));
  } else {
    assert.equal(env.ISSUER.value, origin ?? "http://127.0.0.1:4310");
    for (const name of ["STORAGE_KEY", "SIGNING_SCHEDULE"])
      assert.deepEqual(env[name], { type: "secret" });
    assert.ok(config.triggers.some((t) => t.type === "scheduled"));
  }
  const bundle = join(dir, "bundle");
  const files = readdirSync(bundle, {
    recursive: true,
    withFileTypes: true,
  }).filter((f) => f.isFile() && !f.name.endsWith(".map"));
  assert.ok(files.some((f) => f.name === config.manifest.mainModule));
  // Cloudflare limits the uncompressed modules, excluding source maps and static assets.
  const size = files.reduce(
    (n, f) => n + readFileSync(join(f.parentPath, f.name)).length,
    0,
  );
  assert.ok(
    size < limit,
    app + " exceeds the Workers Free uncompressed size budget",
  );
  console.log(
    app,
    Math.ceil(size / 1024),
    "KiB uncompressed (local estimate), configuration checked",
  );
}
console.log(
  pilot
    ? "Pilot build. No upload performed."
    : "Local rehearsal only. No domains or production database attached.",
);
