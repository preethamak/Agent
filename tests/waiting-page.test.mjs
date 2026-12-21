import test from "node:test";
import assert from "node:assert/strict";
import { waitingPage } from "../apps/issuer/fixture.mjs";
test("manual setup shares only the registered host and preserves runtime confirmation", () => {
  const callback = "https://abscissa.dev/auth/agent/callback";
  const page = waitingPage(
    callback,
    "synthetic-challenge",
    "https://agent-issuer.vercel.app",
  );
  assert.match(page, /<output hidden>synthetic-challenge<\/output>/);
  const setup = page.match(/class="setup"[^>]+href="([^"]+)"/)?.[1];
  assert.equal(
    setup,
    "https://agent-wine-ten-57.vercel.app/console?visit=abscissa.dev",
  );
  assert.match(page, /rel="noreferrer"/);
  assert.doesNotMatch(
    waitingPage(callback, "test", "https://other.example.org"),
    /agent-wine/,
  );
  assert.doesNotMatch(
    waitingPage(
      "http://localhost:4311/callback",
      "test",
      "https://agent-issuer.vercel.app",
    ),
    /agent-wine/,
  );
});

test("only a pinned HTTPS console receives the browser consent option", () => {
  const cb = "https://abscissa.dev/auth/agent/callback";
  const hosted = waitingPage(
    cb,
    "test",
    "https://agent-issuer.vercel.app",
    "abc",
  );
  assert.match(hosted, /Continue in this browser/);
  assert.match(hosted, /<script nonce="abc">/);
  assert.doesNotMatch(
    waitingPage(cb, "test", "https://example.com", "abc"),
    /<script|Continue in this browser/,
  );
});
