import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesDeployment, vercelConfig } from "../apps/web/app/vercel.ts";

const env = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  AGENT_VERCEL_CONSOLE: "1",
  OPERATOR_ORIGIN: "https://app.example.org",
  PILOT_ISSUER: "https://id.example.org",
  PGHOST: "db.example.org",
  PGUSER: "console",
  PGDATABASE: "pilot",
  PGPASSWORD: "test-only",
};
test("The console needs deliberate production configuration and separate permanent origins", () => {
  const config = vercelConfig(env);
  assert.equal(config.origin, env.OPERATOR_ORIGIN);
  assert.equal(config.issuer, env.PILOT_ISSUER);
  assert.equal(config.database.port, 5432);
  for (const key of Object.keys(env))
    assert.equal(vercelConfig({ ...env, [key]: undefined }), null, key);
  for (const change of [
    { VERCEL_ENV: "preview" },
    { AGENT_VERCEL_CONSOLE: "0" },
    { PILOT_ISSUER: env.OPERATOR_ORIGIN },
    { PGHOST: "/tmp/socket" },
    { PGHOST: "postgres://user@db.example.org?sslmode=disable" },
    { PGPORT: "65536" },
    { PGPORT: "0" },
    { PGPORT: "5432.1" },
    { PGPASSWORD: "" },
  ])
    assert.equal(vercelConfig({ ...env, ...change }), null);
  for (const origin of [
    "https://site.vercel.app",
    "https://app.example.org/",
    "https://console.workers.dev",
    "http://app.example.org",
    "https://app.example.org/path",
    "https://user@app.example.org",
  ]) {
    for (const key of ["OPERATOR_ORIGIN", "PILOT_ISSUER"])
      assert.equal(vercelConfig({ ...env, [key]: origin }), null);
  }
});

test("Requests must reach the exact HTTPS console, even on production aliases", () => {
  const h = {
    host: "app.example.org",
    "x-forwarded-host": "app.example.org",
    "x-forwarded-proto": "https",
  };
  assert.equal(matchesDeployment(new Headers(h)), false);
  assert.equal(matchesDeployment(new Headers(h), env.OPERATOR_ORIGIN), true);
  for (const name of Object.keys(h)) {
    const headers = new Headers(h);
    headers.delete(name);
    assert.equal(matchesDeployment(headers, env.OPERATOR_ORIGIN), false);
    headers.set(
      name,
      name === "x-forwarded-proto" ? "http" : "alias.vercel.app",
    );
    assert.equal(matchesDeployment(headers, env.OPERATOR_ORIGIN), false);
  }
});

test("open beta pins production aliases and supports an explicit invite-only fallback", () => {
  const beta = {
    ...env,
    AGENT_DISPOSABLE_PILOT: "1",
    OPERATOR_ORIGIN: "https://agent-wine-ten-57.vercel.app",
    PILOT_ISSUER: "https://agent-issuer.vercel.app",
    VERCEL_PROJECT_PRODUCTION_URL: "agent-wine-ten-57.vercel.app",
    AGENT_PILOT_INVITE_HASH: "a".repeat(64),
  };
  assert.equal(vercelConfig(beta).disposable, true);
  assert.equal(vercelConfig(beta).inviteRequired, false);
  assert.equal(
    vercelConfig({ ...beta, AGENT_PILOT_INVITE_HASH: undefined })
      .inviteRequired,
    false,
  );
  assert.equal(
    vercelConfig({ ...beta, AGENT_BETA_SIGNUP: "invite" }).inviteRequired,
    true,
  );
  for (const diff of [
    { AGENT_DISPOSABLE_PILOT: undefined },
    { OPERATOR_ORIGIN: "https://other.vercel.app" },
    { PILOT_ISSUER: "https://other.vercel.app" },
    { VERCEL_PROJECT_PRODUCTION_URL: "other.vercel.app" },
    { AGENT_BETA_SIGNUP: "invite", AGENT_PILOT_INVITE_HASH: undefined },
    { AGENT_BETA_SIGNUP: "invite", AGENT_PILOT_INVITE_HASH: "bad" },
    { AGENT_BETA_SIGNUP: "unknown" },
    { VERCEL_ENV: "preview" },
  ])
    assert.equal(vercelConfig({ ...beta, ...diff }), null);
});
