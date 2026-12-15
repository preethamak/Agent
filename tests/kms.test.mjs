import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, verify } from "node:crypto";
import { parsePlan, prepareKms } from "../apps/issuer/kms.mjs";
import { rotationMs, overlapMs } from "../apps/issuer/signing.mjs";
import { simulateKms, epoch } from "./kms-simulator.mjs";

const simulated = await simulateKms();
const source = JSON.stringify(simulated.plan);
const plan = parsePlan(source, epoch);
const client = simulated.createClient(plan.region);
const bytes = randomBytes(5000);

test("a managed signing plan pins each public key and region before transport", () => {
  const [a, b] = simulated.plan;
  const reject = (change) =>
    assert.throws(() =>
      parsePlan(JSON.stringify([a, { ...b, ...change }]), epoch),
    );
  reject({ arn: a.arn });
  reject({ kid: a.kid });
  reject({ arn: b.arn.replace(/key\/.+/, "alias/newest") });
  reject({ arn: b.arn.replace("us-east-1", "us-west-2") });
  reject({ arn: b.arn.replace("000000000000:", "111111111111:") });
  reject({ activateAt: new Date(epoch + overlapMs).toISOString() });
  reject({ activateAt: "tomorrow" });
  reject({ endpoint: "untrusted" });
  assert.throws(() => parsePlan(source, epoch - 1));
  assert.throws(() => parsePlan("[]", epoch));
  assert.throws(() => parsePlan(undefined, epoch));
});

test("the real SDK submits only a digest and validates the returned RS256 signature across scheduled changes", async () => {
  let time = epoch;
  const snapshot = await prepareKms(plan, client, () => time);
  const first = snapshot();
  assert.equal(first.due, epoch + rotationMs);
  assert.equal(first.keys.length, 2);
  const proof = await first.keys[0].sign(bytes);
  assert.ok(verify("sha256", bytes, first.keys[0].keyObject(), proof));
  assert.deepEqual(simulated.requests.at(-1), {
    operation: "Sign",
    arn: plan.keys[0].arn,
    bytes: 32,
  });
  await assert.rejects(first.keys[1].sign(bytes), /Verification-only/);
  time = first.due;
  const before = simulated.requests.length;
  await assert.rejects(first.keys[0].sign(bytes), /Issuer signing unavailable/);
  assert.equal(simulated.requests.length, before);
  const during = snapshot();
  assert.equal(during.keys.length, 3);
  assert.equal(during.keys[0].kid, first.keys[1].kid);
  assert.ok(verify("sha256", bytes, during.keys[2].keyObject(), proof));
  assert.ok(
    verify(
      "sha256",
      bytes,
      first.keys[1].keyObject(),
      await during.keys[0].sign(bytes),
    ),
  );
  assert.equal(simulated.requests.at(-1).arn, plan.keys[1].arn);
  await assert.rejects(during.keys[2].sign(bytes), /Verification-only/);
  time += overlapMs;
  const after = snapshot();
  assert.deepEqual(
    after.keys.map((k) => k.kid),
    plan.keys.slice(1).map((k) => k.kid),
  );
  time = after.due + overlapMs;
  assert.deepEqual(
    snapshot().keys.map((k) => k.kid),
    [plan.keys[2].kid],
  );
  assert.equal(snapshot().due, Infinity);
  time = epoch;
  assert.throws(snapshot, /No active issuer key/);
  await assert.rejects(first.keys[0].sign(bytes), /Issuer signing unavailable/);
});

test("a restart does not require access to a retired KMS key", async () => {
  const before = simulated.requests.length;
  const snapshot = await prepareKms(
    plan,
    client,
    () => epoch + rotationMs + overlapMs,
  );
  assert.equal(snapshot().keys[0].kid, plan.keys[1].kid);
  assert.ok(
    !simulated.requests.slice(before).some((r) => r.arn === plan.keys[0].arn),
  );
});

test("startup requires expected KMS metadata, key fingerprints and permission to sign", async () => {
  const wrong = structuredClone(plan);
  wrong.keys[0].kid = "A".repeat(43);
  await assert.rejects(
    prepareKms(wrong, client, () => epoch),
    /Unexpected KMS public key/,
  );
  for (const fault of ["usage", "metadata", "algorithm", "offline"]) {
    simulated.fault = fault;
    await assert.rejects(
      prepareKms(plan, client, () => epoch),
      /Unsupported KMS signing key|Issuer signing unavailable/,
    );
  }
  simulated.fault = null;
});

test("signer failure never falls back to another key and discovery remains available", async () => {
  const snapshot = await prepareKms(plan, client, () => epoch);
  const current = snapshot().keys[0];
  for (const fault of [
    "wrong-key",
    "signature",
    "wrong-algorithm",
    "offline",
  ]) {
    simulated.fault = fault;
    const count = simulated.requests.length;
    await assert.rejects(current.sign(bytes), {
      message: "Issuer signing unavailable",
    });
    assert.equal(simulated.requests.length, count + 1);
    assert.equal(snapshot().keys[0].kid, current.kid);
  }
  simulated.fault = null;
  assert.ok(
    verify("sha256", bytes, current.keyObject(), await current.sign(bytes)),
  );
  client.destroy();
});
