import assert from "node:assert/strict";
import test from "node:test";
import { issuerRequests } from "../apps/issuer/issuer-requests.mjs";
import { runtimeConfig } from "../apps/issuer/node-pilot.mjs";

const issuer = "https://id.pilot.example";
const env = {
  RENDER: "true",
  RENDER_SERVICE_TYPE: "web",
  RENDER_EXTERNAL_HOSTNAME: "agent-pilot.onrender.com",
  AGENT_INGRESS: "render",
  AGENT_ISSUER_JSON: "synthetic",
  AGENT_PILOT_ORIGIN: "https://console.pilot.example",
  AGENT_PILOT_ISSUER: issuer,
  PORT: "10000",
  PGHOST: "database.example",
  PGUSER: "app",
  PGPASSWORD: "synthetic",
  PGDATABASE: "pilot",
};
test("Render deployment needs explicit ingress, one secret source and the web service port", () => {
  assert.deepEqual(runtimeConfig(env).ingress, {
    bind: "0.0.0.0",
    port: 10000,
    healthHost: env.RENDER_EXTERNAL_HOSTNAME,
  });
  for (const key of Object.keys(env))
    assert.throws(() => runtimeConfig({ ...env, [key]: undefined }));
  for (const invalid of [
    { RENDER: "false" },
    { RENDER_SERVICE_TYPE: "cron" },
    { PORT: "0" },
    { PORT: "65536" },
    { PORT: "9000.7" },
    { RENDER_EXTERNAL_HOSTNAME: "other.example" },
    { AGENT_INGRESS: "auto" },
    { AGENT_TLS_KEY: "/key" },
    { AGENT_TLS_CERT: "/cert" },
    { AGENT_ISSUER_FILE: "/file" },
  ])
    assert.throws(() => runtimeConfig({ ...env, ...invalid }));
});
function send(
  handler,
  url,
  host = "id.pilot.example",
  protocol = "https",
  method = "GET",
) {
  const req = { url, method, headers: { host, "x-forwarded-proto": protocol } };
  let code;
  handler(req, {
    writeHead(s, headers) {
      code = s;
      assert.equal(headers["Cache-Control"], "no-store");
    },
    end() {},
  });
  return code;
}
test("Probes do not query PostgreSQL, even after a long idle period", async () => {
  let clock = 0,
    calls = 0,
    cleanups = 0;
  const { handle, drain } = issuerRequests(
    {
      async prune() {
        cleanups++;
      },
      handle() {
        calls++;
      },
    },
    issuer,
    runtimeConfig(env).ingress,
    () => clock,
  );
  clock += 3600000;
  assert.equal(
    send(handle, "/healthz", env.RENDER_EXTERNAL_HOSTNAME, "http"),
    204,
  );
  assert.equal(
    send(handle, "/healthz", "id.pilot.example", "https", "HEAD"),
    204,
  );
  assert.equal(send(handle, "/healthz", "wrong.example"), 421);
  assert.equal(send(handle, "/auth", env.RENDER_EXTERNAL_HOSTNAME), 421);
  assert.equal(send(handle, "/auth", "id.pilot.example", "http"), 400);
  assert.deepEqual([calls, cleanups], [0, 0]);
  send(handle, "/auth");
  send(handle, "/auth");
  assert.deepEqual([calls, cleanups], [2, 1]);
  await drain();
  clock += 299999;
  send(handle, "/auth");
  assert.equal(cleanups, 1);
  clock += 1;
  send(handle, "/auth");
  await drain();
  assert.deepEqual([calls, cleanups], [4, 2]);
});
test("One cleanup remains in flight across concurrent visits and drains before shutdown", async () => {
  const pending = Promise.withResolvers();
  let clock = 0,
    count = 0;
  const { handle, drain } = issuerRequests(
    {
      prune() {
        count++;
        return pending.promise;
      },
      handle() {},
    },
    issuer,
    undefined,
    () => clock,
  );
  clock += 300000;
  send(handle, "/auth");
  clock += 300000;
  send(handle, "/auth");
  assert.equal(count, 1);
  const done = drain();
  pending.resolve();
  await done;
  assert.equal(drain(), undefined);
});
