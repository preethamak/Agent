import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, chmod } from "node:fs/promises";
import { createPrivateKey } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { rotationMs, signingKeys } from "../apps/issuer/signing.mjs";

test("Pilot bootstrap writes private, distinct keys once and refuses replacements", async () => {
  const directory = await mkdtemp(join(tmpdir(), "agent-bootstrap-"));
  try {
    const file = join(directory, "secrets.json");
    const run = () =>
      spawnSync(process.execPath, ["scripts/init-pilot.mjs", file], {
        encoding: "utf8",
      });
    await chmod(directory, 0o755);
    assert.notEqual(run().status, 0);
    await chmod(directory, 0o700);
    const result = run();
    assert.equal(result.status, 0);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    const contents = await readFile(file, "utf8");
    const { STORAGE_KEY, SIGNING_SCHEDULE } = JSON.parse(contents);
    assert.equal(Buffer.from(STORAGE_KEY, "base64url").length, 32);
    assert.ok(
      !result.stdout.includes(STORAGE_KEY) &&
        !result.stdout.includes("PRIVATE KEY"),
    );
    const plans = JSON.parse(SIGNING_SCHEDULE);
    const keys = plans.map(({ pem }) => createPrivateKey(pem));
    assert.equal(keys.length, 3);
    for (const i of [1, 2]) {
      assert.equal(plans[i].at - plans[i - 1].at, rotationMs);
      assert.equal(signingKeys(keys[i - 1], keys[i]).length, 2);
    }
    assert.notEqual(run().status, 0);
    assert.ok((await readFile(file, "utf8")) === contents);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
