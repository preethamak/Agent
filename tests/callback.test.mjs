import test from "node:test";
import assert from "node:assert/strict";
import {
  developmentCallback,
  exampleCallback,
} from "../packages/registry/callback.ts";

test("Development sites use a distinct host and keep the exact callback path", () => {
  assert.deepEqual(developmentCallback(exampleCallback), {
    origin: "http://127.0.0.4:4313",
    sector: "127.0.0.4",
    callback: exampleCallback,
  });
  const callback = "http://127.0.0.99:65535/auth/agent_1/Callback";
  assert.equal(developmentCallback(callback)?.callback, callback);
});

test("A site must use a canonical callback on a spare loopback host", () => {
  for (const value of [
    "http://127.0.0.4:4313/auth/agent/start",
    "http://127.0.0.4:4313/workspace",
    null,
    [],
    123,
    false,
    "",
    "https://app.example/callback",
    ...[1, 2, 3].map((host) => "http://127.0.0." + host + ":4313/callback"),
    "http://127.0.0.4:800/callback",
    "http://127.0.0.4:65536/callback",
    "http://127.0.0.4:04313/callback",
    "http://localhost:4313/callback",
    "http://client@127.0.0.4:4313/callback",
    ...[
      "?state=a",
      "#done",
      "%20",
      "/*",
      "/../cb",
      "//cb",
      " ",
      "\n",
      "/".repeat(190),
    ].map((s) => exampleCallback + s),
  ])
    assert.equal(developmentCallback(value), null, String(value));
});
