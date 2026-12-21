import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  allowSignupAttempt,
  validPilotInvite,
} from "../apps/web/app/pilot-invite.ts";

test("beta enrollment rejects missing, malformed and incorrect invitations", () => {
  const token = "a".repeat(64);
  const hash = createHash("sha256").update(token).digest("hex");
  assert.equal(validPilotInvite(token, hash), true);
  for (const candidate of [
    undefined,
    null,
    1,
    "",
    "b".repeat(64),
    token + " ",
    hash,
  ]) {
    assert.equal(validPilotInvite(candidate, hash), false);
  }
  assert.equal(validPilotInvite(token, undefined), false);
  assert.equal(validPilotInvite(token, "bad"), false);
});
test("signup bursts are limited separately and reset after a minute", () => {
  for (let i = 0; i < 8; i++)
    assert.equal(allowSignupAttempt("first", 1000), true);
  assert.equal(allowSignupAttempt("first", 60999), false);
  assert.equal(allowSignupAttempt("second", 60999), true);
  assert.equal(allowSignupAttempt("first", 61000), true);
});
