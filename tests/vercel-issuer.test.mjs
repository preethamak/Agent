import test from "node:test";
import assert from "node:assert/strict";
import { vercelConfig, vercelHandler } from "../apps/issuer/vercel-handler.mjs";
const env = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  AGENT_VERCEL_ISSUER: "1",
  AGENT_PILOT_ORIGIN: "https://console.pilot.example",
  AGENT_PILOT_ISSUER: "https://id.pilot.example",
  PGHOST: "db.example.org",
  PGUSER: "issuer",
  PGDATABASE: "pilot",
  PGPASSWORD: "test-only",
  AGENT_ISSUER_JSON: "{}",
};
test("Vercel issuer requires explicit activation, permanent origins, and isolated service settings", () => {
  assert.equal(vercelConfig(env).issuer, env.AGENT_PILOT_ISSUER);
  for (const diff of [
    { VERCEL_ENV: "preview" },
    { AGENT_VERCEL_ISSUER: undefined },
    { AGENT_PILOT_ISSUER: "https://example.vercel.app" },
    { AGENT_PILOT_ORIGIN: "https://example.vercel.app" },
    { AGENT_PILOT_ISSUER: "https://example.workers.dev" },
    { AGENT_PILOT_ORIGIN: env.AGENT_PILOT_ISSUER },
    { AGENT_INGRESS: "render" },
    { AGENT_ISSUER_FILE: "/unused" },
    { PGPASSWORD: "" },
    { AGENT_ISSUER_JSON: "{" },
    { NODE_TLS_REJECT_UNAUTHORIZED: "0" },
  ]) {
    assert.throws(() => vercelConfig({ ...env, ...diff }));
  }
});
function call(handle, host = "id.pilot.example", proto = "https") {
  const headers = {};
  const response = {
    setHeader(k, v) {
      headers[k] = v;
    },
    writeHead(n) {
      this.status = n;
    },
    end() {
      this.done = true;
    },
  };
  return handle(
    {
      headers: { host, "x-forwarded-host": host, "x-forwarded-proto": proto },
      url: "/healthz",
      method: "GET",
    },
    response,
  ).then(() => {
    assert.match(headers["Cache-Control"], /no-store/);
    assert.ok(response.done);
    return response.status;
  });
}
test("Vercel rejects invalid ingress before connecting, retries failures and shares warm initialization", async () => {
  let starts = 0,
    closes = 0;
  const connect = async (options) => {
    assert.equal(options.maxConnections, 2);
    if (++starts === 1) throw Error("cannot reach database");
    return {
      handle(req, res) {
        res.writeHead(204);
        res.end();
      },
      close() {
        closes++;
      },
    };
  };
  const disabled = vercelHandler(() => vercelConfig({}), connect);
  assert.equal(await call(disabled.handle), 503);
  const runtime = vercelHandler(() => vercelConfig(env), connect);
  assert.equal(await call(runtime.handle, "other.example"), 421);
  assert.equal(await call(runtime.handle, undefined, "http"), 400);
  assert.equal(starts, 0);
  assert.equal(await call(runtime.handle), 503);
  assert.deepEqual(
    await Promise.all([call(runtime.handle), call(runtime.handle)]),
    [204, 204],
  );
  assert.equal(starts, 2);
  await runtime.close();
  assert.equal(closes, 1);
});

test("disposable issuer accepts only the reviewed production project origins", () => {
  const beta = {
    ...env,
    AGENT_DISPOSABLE_PILOT: "1",
    AGENT_PILOT_ORIGIN: "https://agent-wine-ten-57.vercel.app",
    AGENT_PILOT_ISSUER: "https://agent-issuer.vercel.app",
    VERCEL_PROJECT_PRODUCTION_URL: "agent-issuer.vercel.app",
  };
  assert.equal(vercelConfig(beta).issuer, beta.AGENT_PILOT_ISSUER);
  for (const diff of [
    { AGENT_DISPOSABLE_PILOT: undefined },
    { AGENT_PILOT_ISSUER: "https://unreviewed.vercel.app" },
    { AGENT_PILOT_ORIGIN: "https://unreviewed.vercel.app" },
    { VERCEL_PROJECT_PRODUCTION_URL: "different.vercel.app" },
    { VERCEL_PROJECT_PRODUCTION_URL: undefined },
    { VERCEL_ENV: "preview" },
  ])
    assert.throws(() => vercelConfig({ ...beta, ...diff }));
});
