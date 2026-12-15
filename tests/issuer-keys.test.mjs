import test from "node:test";
import assert from "node:assert/strict";
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  verify,
} from "node:crypto";
import {
  chmod,
  cp,
  mkdtemp,
  readFile,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  issuerStorageKey,
  loadSchedule,
} from "../apps/issuer/local-schedule.mjs";
import {
  idTokenSeconds,
  IssuerKey,
  rotationMs,
  overlapMs,
  signingKeys,
} from "../apps/issuer/signing.mjs";

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), "issuer-rotation-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const secret = randomBytes(32);
  return {
    dir,
    file: join(dir, "rotation", "schedule"),
    read: (now) => loadSchedule(dir, secret, now),
  };
}
const ids = ({ keys }) => keys.map((key) => key.kid);
const proof = Buffer.from("local signing key continuity test");

test("a cold restore requires the matching storage key and complete issuer directory", async (t) => {
  const { dir } = await workspace(t);
  const live = join(dir, "issuer");
  const backup = join(dir, "backup");
  const secret = await issuerStorageKey(live);
  const first = await loadSchedule(live, secret, 1);
  const promoted = await loadSchedule(live, secret, 1 + rotationMs);
  assert.equal(promoted.keys[0].kid, first.keys[1].kid);
  const signed = await promoted.keys[0].sign(proof);
  await cp(live, backup, { recursive: true });
  await unlink(join(live, "state.key"));
  await assert.rejects(issuerStorageKey(live), { code: "ENOENT" });
  await assert.rejects(stat(join(live, "state.key")), { code: "ENOENT" });
  await rm(join(live, "rotation"), { recursive: true });
  await assert.rejects(
    loadSchedule(live, secret, promoted.due),
    /Missing issuer schedule/,
  );
  const restored = await loadSchedule(
    backup,
    await issuerStorageKey(backup),
    promoted.due - 1,
  );
  assert.deepEqual(ids(restored), ids(promoted));
  assert.ok(verify("sha256", proof, restored.keys[0].keyObject(), signed));
  assert.deepEqual(
    ids(
      await loadSchedule(backup, await issuerStorageKey(backup), promoted.due),
    ),
    ids(promoted).slice(0, 2),
  );
});

test("a legacy issuer keeps its key ID and prepublishes its successor", async (t) => {
  const { dir, file, read } = await workspace(t);
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 3072,
  });
  const legacy = join(dir, "development.pem");
  await writeFile(legacy, privateKey.export({ type: "pkcs8", format: "pem" }), {
    mode: 0o600,
  });
  const before = await read(0);
  assert.equal(before.keys.length, 2);
  assert.equal(
    before.keys[0].kid,
    createHash("sha256")
      .update(publicKey.export({ type: "spki", format: "der" }))
      .digest("base64url"),
  );
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "rotation"))).mode & 0o777, 0o700);
  assert.equal(before.due, rotationMs);
  assert.deepEqual(ids(await read(rotationMs - 1)), ids(before));
  await assert.rejects(before.keys[1].sign(proof), /Verification-only/);
  const oldSignature = await before.keys[0].sign(proof);

  const during = await read(rotationMs);
  const [active, staged, retiring] = during.keys;
  assert.equal(retiring.kid, before.keys[0].kid);
  assert.equal(active.kid, before.keys[1].kid);
  assert.ok(!ids(before).includes(staged.kid));
  assert.ok(verify("sha256", proof, retiring.keyObject(), oldSignature));
  await assert.rejects(retiring.sign(proof), /Verification-only/);
  const newSignature = await active.sign(proof);
  assert.ok(verify("sha256", proof, before.keys[1].keyObject(), newSignature));
  assert.ok(!verify("sha256", proof, retiring.keyObject(), newSignature));
  assert.ok(overlapMs > idTokenSeconds * 1000);
  assert.equal(during.due, rotationMs + overlapMs);
  assert.deepEqual(ids(await read(during.due - 1)), ids(during));
  const after = await read(during.due);
  assert.deepEqual(ids(after), [active.kid, staged.kid]);
  assert.equal(after.due, 2 * rotationMs);
  const delayed = await read(5 * rotationMs);
  assert.equal(delayed.keys[0].kid, staged.kid);
  assert.equal(delayed.keys[2].kid, active.kid);
  assert.equal(delayed.due, 5 * rotationMs + overlapMs);
});

test("issuer startup rejects a wrong key, unsafe permissions, changed or missing state", async (t) => {
  const { dir, file, read } = await workspace(t);
  const initial = await read(100);
  const bytes = await readFile(file);
  await assert.rejects(loadSchedule(dir, randomBytes(32), 200));
  await chmod(file, 0o644);
  await assert.rejects(read(200), /Private file required/);
  await chmod(file, 0o600);
  const altered = Buffer.from(bytes);
  altered[42] = altered[42] === 65 ? 66 : 65;
  await writeFile(file, altered);
  await assert.rejects(read(200));
  assert.ok(altered.equals(await readFile(file)));
  await writeFile(file, bytes);
  assert.deepEqual(ids(await read(201)), ids(initial));
  await unlink(file);
  await assert.rejects(read(202), { code: "ENOENT" });
});

test("issuer rejects weak, private or repeated verification keys", () => {
  const weak = generateKeyPairSync("rsa", { modulusLength: 2048 });
  assert.throws(() => new IssuerKey(weak.publicKey), /3072/);
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 3072 });
  assert.throws(() => new IssuerKey(privateKey), /public/);
  assert.throws(() => signingKeys(privateKey, privateKey), /Duplicate/);
});
