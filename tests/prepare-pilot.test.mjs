import assert from "node:assert/strict";
import test from "node:test";
import { preparePilot } from "../scripts/prepare-pilot.mjs";

const issuer = "https://id.pilot.example";
const metadata = {
  issuer,
  authorization_endpoint: issuer + "/auth",
  token_endpoint: issuer + "/token",
  jwks_uri: issuer + "/jwks",
  scopes_supported: ["openid"],
  response_types_supported: ["code"],
  code_challenge_methods_supported: ["S256"],
  id_token_signing_alg_values_supported: ["RS256"],
  token_endpoint_auth_methods_supported: ["private_key_jwt"],
};
test("One preflight handles a sleeping web service without starting a transaction", async () => {
  const replies = [
    new Response(null, { status: 503 }),
    new Response("Loading", {
      headers: { "Content-Type": "text/html; charset=UTF-8" },
    }),
    Response.json(metadata),
  ];
  const delays = [];
  const attempts = await preparePilot(issuer, {
    async request(url, options) {
      assert.equal(url, issuer + "/.well-known/openid-configuration");
      assert.equal(options.redirect, "manual");
      assert.equal(options.credentials, "omit");
      assert.deepEqual(options.headers, { Accept: "application/json" });
      assert.ok(!options.body);
      return replies.shift();
    },
    sleep: async (n) => delays.push(n),
  });
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [3000, 6000]);
});
test("Never follow redirects, accept mismatched discovery, or retry a denial", async () => {
  for (const response of [
    Response.redirect("https://wrong.example"),
    new Response(null, { status: 403 }),
    Response.json({ ...metadata, issuer: "https://wrong.example" }),
    Response.json({ ...metadata, jwks_uri: "https://other.example/key" }),
    Response.json({ ...metadata, code_challenge_methods_supported: [] }),
    Response.json({
      ...metadata,
      token_endpoint_auth_methods_supported: ["none"],
    }),
  ]) {
    let requests = 0;
    await assert.rejects(
      preparePilot(issuer, {
        request: async () => {
          requests++;
          return response;
        },
        sleep: async () => {},
      }),
      /Unexpected/,
    );
    assert.equal(requests, 1);
  }
  await assert.rejects(
    preparePilot("http://id.pilot.example"),
    /Invalid issuer/,
  );
});
test("Cold start retries have a hard upper bound", async () => {
  let count = 0;
  await assert.rejects(
    preparePilot(issuer, {
      request: async () => {
        count++;
        return new Response(null, { status: 502 });
      },
      sleep: async () => {},
    }),
    /still unavailable/,
  );
  assert.equal(count, 8);
});
