import test from "node:test";
import assert from "node:assert/strict";
import { exampleCallback as callback } from "../packages/registry/callback.ts";
import { validateSite } from "../packages/registry/site-details.ts";

test("Site metadata comes from the callback and the server", () => {
  assert.deepEqual(
    validateSite({
      name: "  Atlas  ",
      callback,
      sector: "board",
      environment: "production",
      origin: "https://other.example",
    }),
    {
      ok: true,
      site: {
        name: "Atlas",
        callback,
        sector: "127.0.0.4",
        origin: "http://127.0.0.4:4313",
        environment: "development",
      },
    },
  );
});

test("Site errors identify the field the owner can fix", () => {
  for (const name of [
    null,
    ["Atlas"],
    "",
    "   ",
    "A".repeat(49),
    "a\nb",
    "abc\u202edef",
  ]) {
    assert.equal(validateSite({ name, callback }).field, "name");
  }
  for (const name of ["ಬೋರ್ಡ್", "Oak & Pine", "3rd place"]) {
    assert.equal(validateSite({ name, callback }).ok, true);
    assert.equal(
      validateSite({ name, callback: "https://example.com/auth/callback" })
        .field,
      "callback",
    );
  }
});
