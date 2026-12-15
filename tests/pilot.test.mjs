import assert from "node:assert/strict";
import test from "node:test";
import { pilotOrigins } from "@agent/identity/development";

test("Pilot configuration requires two separate canonical HTTPS origins", () => {
  const web = "https://console.example.com",
    issuer = "https://id.example.com";
  assert.equal(pilotOrigins(), undefined);
  assert.deepEqual(pilotOrigins(web, issuer), { consoleOrigin: web, issuer });
  assert.throws(() => pilotOrigins(web, web));
  for (const invalid of [
    undefined,
    "",
    "https://localhost",
    "http://id.example.com",
    "https://127.0.0.1",
    "https://test.localhost",
    issuer + "/",
    issuer + "?x",
    issuer + "#a",
    issuer + ":8443",
    "https://user@id.example.com",
    "https://-bad.example.com",
    "https://ID.example.com",
  ]) {
    assert.throws(() => pilotOrigins(web, invalid));
    assert.throws(() => pilotOrigins(invalid, issuer));
  }
});
