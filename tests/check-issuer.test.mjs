import { test } from "node:test";
import assert from "node:assert/strict";
import { checkIssuer } from "../scripts/check-issuer.mjs";

const site = "https://console.example.org";
const id = "https://id.example.org";
const key = {
  kty: "RSA",
  alg: "RS256",
  use: "sig",
  kid: "a",
  e: "AQAB",
  n: "test",
};

function fixture(changes = {}, keys = [key]) {
  const calls = [];
  const get = async (url, options) => {
    assert.equal(options.redirect, "error");
    calls.push(url);
    if (url === id + "/keys") return Response.json({ keys });
    assert.equal(url, id + "/.well-known/openid-configuration");
    return Response.json({
      issuer: id,
      authorization_endpoint: id + "/authorize",
      token_endpoint: id + "/token",
      jwks_uri: id + "/keys",
      response_types_supported: ["code"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["private_key_jwt"],
      token_endpoint_auth_signing_alg_values_supported: ["ES256"],
      id_token_signing_alg_values_supported: ["RS256"],
      ...changes,
    });
  };
  return { calls, get };
}

test("read only the pinned discovery and public key documents during rotation", async () => {
  const { calls, get } = fixture({}, [key, { ...key, kid: "b" }]);
  assert.equal(await checkIssuer(site, id, get), 2);
  assert.equal(calls.length, 2);
});

test("stop before fetching keys on a stale issuer, off-site endpoint or missing capability", async () => {
  for (const change of [
    { issuer: site },
    { jwks_uri: site + "/keys" },
    { token_endpoint: site + "/token" },
    { authorization_endpoint: "https://user@id.example.org/start" },
    { code_challenge_methods_supported: [] },
    { token_endpoint_auth_methods_supported: ["none"] },
  ]) {
    const { calls, get } = fixture(change);
    await assert.rejects(
      checkIssuer(site, id, get),
      /mismatch|Unexpected endpoint|Missing capability/,
    );
    assert.equal(calls.length, 1);
  }
});

test("reject missing, duplicate and unexpected public key records", async () => {
  for (const keys of [
    [],
    [key, key],
    [{ ...key, d: "fixture" }],
    [{ ...key, kid: "" }],
  ]) {
    await assert.rejects(
      checkIssuer(site, id, fixture({}, keys).get),
      /Unexpected public signing keys/,
    );
  }
});

test("configuration errors make no requests", async () => {
  const { calls, get } = fixture();
  await assert.rejects(checkIssuer(undefined, undefined, get));
  await assert.rejects(checkIssuer(site, site, get));
  assert.equal(calls.length, 0);
});
