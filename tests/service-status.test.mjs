import test from "node:test";
import assert from "node:assert/strict";
import { statusReader } from "../apps/web/app/service-status.ts";

test("Public status uses only pinned destinations and shares a short cache across page loads", async () => {
  const issuer = "https://id.example.org";
  let current = 0;
  const paths = [];
  const check = statusReader(
    async (url, options) => {
      assert.equal(options.redirect, "error");
      assert.equal(options.credentials, "omit");
      paths.push(url);
      if (url.endsWith("/healthz")) return new Response(null, { status: 204 });
      if (url.endsWith("/jwks"))
        return Response.json({ keys: [{ kid: "beta", kty: "EC" }] });
      return Response.json({
        issuer,
        authorization_endpoint: issuer + "/auth",
        token_endpoint: issuer + "/token",
        jwks_uri: issuer + "/jwks",
      });
    },
    () => current,
  );
  assert.equal(await check(undefined), null);
  assert.deepEqual(paths, []);
  const [a, b] = await Promise.all([check(issuer), check(issuer)]);
  assert.equal(a, b);
  assert.ok(a.http && a.discovery && a.keys);
  current = 59999;
  await check(issuer);
  assert.equal(paths.length, 3);
  current++;
  await check(issuer);
  assert.equal(paths.length, 6);
});
test("Status reports failed and mismatched checks without returning response bodies", async () => {
  const check = statusReader(async (url) => {
    if (url.endsWith("/healthz")) throw Error("internal details");
    if (url.endsWith("/jwks")) return Response.json({ keys: [] });
    return Response.json({
      issuer: "https://elsewhere.example",
      error: "internal details",
    });
  });
  const status = await check("https://id.example.org");
  assert.equal(status.http, false);
  assert.equal(status.discovery, false);
  assert.equal(status.keys, false);
  assert.doesNotMatch(JSON.stringify(status), /elsewhere|internal/);
});
