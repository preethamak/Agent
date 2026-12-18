import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { overlapMs } from "../apps/issuer/signing.mjs";

function check(plan) {
  const result = spawnSync(process.execPath, ["scripts/check-kms-plan.mjs"], {
    env: { AGENT_KMS_PLAN: plan },
    encoding: "utf8",
    timeout: 8000,
  });
  assert.equal(result.error, undefined);
  const output = result.stdout + result.stderr;
  assert.doesNotMatch(output, /arn:aws:|000000000000|sensitive-input/);
  return { status: result.status, output };
}

test("offline plan check explains the changeover and flags missing successors without exposing input", () => {
  const now = Date.now();
  const versions = [now - 3 * overlapMs, now - 10000, now + 2 * overlapMs].map(
    (time, i) => ({
      arn:
        "arn:aws:kms:us-east-1:000000000000:key/00000000-0000-4000-8000-00000000000" +
        i,
      kid: randomBytes(32).toString("base64url"),
      activateAt: new Date(time).toISOString(),
    }),
  );
  const scheduled = check(JSON.stringify(versions));
  assert.equal(scheduled.status, 0);
  assert.match(scheduled.output, /Active version 2 of 3/);
  assert.match(scheduled.output, /Previous public key retires/);
  assert.ok(scheduled.output.includes(versions[2].activateAt));
  for (const { kid } of versions) assert.ok(!scheduled.output.includes(kid));
  const expiring = check(JSON.stringify(versions.slice(0, 2)));
  assert.equal(expiring.status, 2);
  assert.match(expiring.output, /No successor/);
  assert.equal(check("sensitive-input").status, 1);
});
