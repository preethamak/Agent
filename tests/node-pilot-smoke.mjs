// Run the actual Node release entry point with a private, throwaway cluster.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { get } from "node:https";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Registry } from "@agent/registry";

const dir = process.env.AGENT_TEST_SOCKET;
if (
  !dir ||
  dir !== process.env.PGHOST ||
  process.env.AGENT_TEST_HTTPS !== "1" ||
  process.env.PGPORT !== "55437"
)
  throw new Error("Requires the isolated TLS rehearsal");
// Reuse the disposable TLS database to exercise the Vercel connection path.
const registry = Registry.hosted({
  host: "localhost",
  port: Number(process.env.PGPORT),
  user: process.env.PGUSER,
  database: "agent_test",
  password: (await readFile(join(dir, "pw"), "utf8")).trim(),
});
try {
  const connection = await registry.transaction(
    async (client) =>
      (
        await client.query(
          "SELECT ssl, current_database() AS db FROM pg_stat_ssl WHERE pid = pg_backend_pid()",
        )
      ).rows[0],
  );
  assert.deepEqual(connection, { ssl: true, db: "agent_test" });
  console.log("Hosted console pool reached disposable PostgreSQL over TLS");
} finally {
  await registry.close();
}

const file = join(dir, "issuer.json");
execFileSync(process.execPath, ["scripts/init-pilot.mjs", file], {
  stdio: "ignore",
});
const origin = "https://id.pilot.example";
const launcher = {
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    PGHOST: "127.0.0.1",
    PGPORT: "55437",
    PGUSER: "pilot_issuer",
    PGDATABASE: "agent_test",
    PGPASSWORD: (await readFile(join(dir, "issuer-pw"), "utf8")).trim(),
    NODE_EXTRA_CA_CERTS: join(dir, "tls.crt"),
    AGENT_PILOT_ORIGIN: "https://console.pilot.example",
    AGENT_PILOT_ISSUER: origin,
    AGENT_TLS_CERT: join(dir, "tls.crt"),
    AGENT_TLS_KEY: join(dir, "tls.key"),
    AGENT_ISSUER_FILE: file,
  },
};
const entry = ["apps/issuer/node-pilot.mjs"];
const mismatch = spawnSync(process.execPath, entry, {
  env: { ...launcher.env, AGENT_PILOT_ISSUER: "https://wrong.pilot.example" },
  encoding: "utf8",
  timeout: 5000,
});
assert.equal(mismatch.status, 1);
assert.equal(
  mismatch.stderr.trim(),
  "Issuer startup failed during issuer and TLS files",
);
// Exercise the deployed entry point with an accidental column grant.
const sql = (statement) =>
  execFileSync("psql", [
    "-Xq",
    "-v",
    "ON_ERROR_STOP=1",
    "-h",
    dir,
    "-p",
    "55437",
    "-d",
    "agent_test",
    "-c",
    statement,
  ]);
sql("GRANT SELECT (label) ON public.operator_key_changes TO pilot_issuer");
try {
  const unsafe = spawnSync(process.execPath, entry, {
    ...launcher,
    stdio: "pipe",
    encoding: "utf8",
    timeout: 5000,
  });
  assert.equal(unsafe.status, 1);
  assert.equal(unsafe.stdout, "");
  assert.equal(
    unsafe.stderr.trim(),
    "Issuer startup failed during database, key schedule and listener",
  );
} finally {
  sql("REVOKE SELECT (label) ON public.operator_key_changes FROM pilot_issuer");
}
const child = spawn(process.execPath, entry, launcher);
const exited = once(child, "exit");
function request(path, host = "id.pilot.example") {
  return new Promise((resolve, reject) => {
    const req = get(
      {
        hostname: "127.0.0.1",
        port: 4310,
        path,
        servername: "id.pilot.example",
        headers: { host },
        agent: false,
        signal: AbortSignal.timeout(5000),
      },
      async (res) => {
        try {
          let text = "";
          for await (const chunk of res) text += chunk;
          resolve({ status: res.statusCode, body: text });
        } catch (err) {
          reject(err);
        }
      },
    );
    req.on("error", reject);
  });
}
try {
  const ready = await Promise.race([
    once(child.stdout, "data", { signal: AbortSignal.timeout(12000) }),
    exited,
  ]);
  assert.match(String(ready[0]), /Node issuer ready/);
  const path = "/.well-known/openid-configuration";
  const discovery = await request(path);
  assert.equal(discovery.status, 200);
  const metadata = JSON.parse(discovery.body);
  assert.equal(metadata.issuer, origin);
  const jwks = new URL(metadata.jwks_uri);
  assert.equal(jwks.origin, origin);
  const { keys } = JSON.parse((await request(jwks.pathname)).body);
  assert.equal(keys.length, 2);
  assert.ok(keys.every((k) => k.kid && !("d" in k)));
  assert.equal((await request(path, "other.pilot.example")).status, 421);
} finally {
  child.kill("SIGTERM");
  const timer = setTimeout(() => child.kill("SIGKILL"), 15000);
  try {
    assert.deepEqual(await exited, [0, null]);
  } finally {
    clearTimeout(timer);
  }
}
console.log(
  "Node issuer launch, discovery, public keys, host check and shutdown passed",
);
