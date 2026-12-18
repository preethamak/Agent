import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { Registry, RegistryError } from "@agent/registry";
import { Operators } from "@agent/registry/operators";
import { Passkeys } from "@agent/registry/passkeys";

const db = new Registry(resolve(".local/registry/socket"), "agent_test");
const operators = new Operators(db);
const keys = new Passkeys(db);
const nonce = () => randomBytes(32).toString("hex");
const credential = () => ({
  id: randomUUID(),
  publicKey: randomBytes(32),
  counter: 0,
});
const proof = (key) => ({ id: key.id, previous: 0, next: 0 });
const add = { action: "add", label: "Spare key" };
after(() => db.close());

async function account() {
  const id = randomUUID(),
    session = nonce(),
    first = credential();
  await operators.register(id, "Tester", null, first, session);
  const [original] = (await keys.list(session)).keys;
  return { session, id, first, original };
}

async function verify(a, change = add) {
  const challenge = nonce();
  await keys.begin(a.session, a.id, change, challenge);
  return keys.take(a.session, challenge, "verify");
}

async function backup(a) {
  const reg = nonce(),
    second = credential();
  const exclude = await keys.confirm(
    a.session,
    await verify(a),
    proof(a.first),
    reg,
  );
  assert.deepEqual(
    exclude.map((key) => key.id),
    [a.first.id],
  );
  const attempt = await keys.take(a.session, reg, "register");
  await keys.add(a.session, attempt, second);
  return second;
}

test("Key changes stay bound to the account, session, challenge and step", async () => {
  const a = await account(),
    b = await account();
  const challenge = nonce(),
    reg = nonce();
  const allowed = await keys.begin(a.session, a.id, add, challenge);
  assert.deepEqual(
    allowed.map((k) => k.id),
    [a.first.id],
  );
  await assert.rejects(
    keys.begin(b.session, a.id, add, nonce()),
    RegistryError,
  );
  await assert.rejects(
    keys.take(b.session, challenge, "verify"),
    RegistryError,
  );
  await assert.rejects(
    keys.take(a.session, challenge, "register"),
    RegistryError,
  );
  const result = await Promise.allSettled(
    [1, 2].map(() => keys.take(a.session, challenge, "verify")),
  );
  assert.equal(result.filter((x) => x.status === "fulfilled").length, 1);
  const attempt = result.find((x) => x.status === "fulfilled").value;
  await assert.rejects(
    keys.add(a.session, attempt, credential()),
    RegistryError,
  );
  await assert.rejects(
    keys.confirm(a.session, attempt, proof(b.first), reg),
    RegistryError,
  );
  await keys.confirm(a.session, await verify(a), proof(a.first), reg);
  await assert.rejects(keys.take(b.session, reg, "register"), RegistryError);
  await assert.rejects(keys.take(a.session, reg, "verify"), RegistryError);
  const registration = await keys.take(a.session, reg, "register");
  await assert.rejects(keys.take(a.session, reg, "register"), RegistryError);
  await assert.rejects(
    keys.add(a.session, registration, b.first),
    RegistryError,
  );
  assert.equal((await keys.list(a.session)).keys.length, 1);
});

test("Expired, superseded and signed-out requests cannot register a passkey", async () => {
  const a = await account(),
    expired = nonce(),
    old = nonce();
  await keys.begin(a.session, a.id, add, old);
  await keys.begin(a.session, a.id, add, expired);
  await assert.rejects(keys.take(a.session, old, "verify"), RegistryError);
  await db.transaction((sql) =>
    sql.query(
      "UPDATE operator_key_changes SET expires_at=now() WHERE session_digest=$1",
      [a.session],
    ),
  );
  await assert.rejects(keys.take(a.session, expired, "verify"), RegistryError);
  const reg = nonce();
  await keys.confirm(a.session, await verify(a), proof(a.first), reg);
  const pending = await keys.take(a.session, reg, "register");
  await operators.signOut(a.session);
  await assert.rejects(
    keys.add(a.session, pending, credential()),
    RegistryError,
  );
  assert.equal(await keys.list(a.session), null);
});

test("Removal needs a different live key and blocks stale sign-in, other sessions and pending changes", async () => {
  const a = await account(),
    b = await account(),
    other = nonce();
  const remove = { action: "remove", handle: a.original.handle };
  await assert.rejects(verify(a, remove), /another passkey/);
  const second = await backup(a);
  await operators.signedIn(a.first.id, 0, 0, other);
  await assert.rejects(
    verify(a, { ...add, label: " spare KEY " }),
    /already have/,
  );
  await assert.rejects(
    verify(a, { ...remove, handle: b.original.handle }),
    RegistryError,
  );
  await assert.rejects(
    keys.confirm(a.session, await verify(a, remove), proof(a.first), null),
    RegistryError,
  );
  const pending = nonce();
  await keys.confirm(
    other,
    await verify({ ...a, session: other }, { ...add, label: "Laptop" }),
    proof(a.first),
    pending,
  );
  const stale = await operators.credential(a.first.id);
  const challenge = nonce();
  const allowed = await keys.begin(a.session, a.id, remove, challenge);
  assert.deepEqual(
    allowed.map((k) => k.id),
    [second.id],
  );
  await keys.confirm(
    a.session,
    await keys.take(a.session, challenge, "verify"),
    proof(second),
    null,
  );
  assert.ok(await operators.dashboard(a.session));
  assert.equal(await operators.dashboard(other), null);
  await assert.rejects(keys.take(other, pending, "register"), RegistryError);
  assert.equal(await operators.credential(a.first.id), null);
  await assert.rejects(
    operators.signedIn(stale.credential.id, 0, 0, nonce()),
    RegistryError,
  );
  const info = await keys.list(a.session);
  assert.deepEqual(
    info.keys.map((k) => k.label),
    ["Spare key"],
  );
  assert.deepEqual(Object.keys(info.keys[0]).sort(), [
    "created",
    "handle",
    "label",
  ]);
  assert.ok(await operators.credential(second.id));
});

test("Competing removals cannot leave an operator without a passkey", async () => {
  const a = await account();
  const second = await backup(a),
    other = nonce();
  await operators.signedIn(second.id, 0, 0, other);
  const spare = (await keys.list(other)).keys.find(
    (k) => k.label === add.label,
  );
  const one = await verify(a, { action: "remove", handle: a.original.handle });
  const two = await verify(
    { ...a, session: other },
    { action: "remove", handle: spare.handle },
  );
  const results = await Promise.allSettled([
    keys.confirm(a.session, one, proof(second), null),
    keys.confirm(other, two, proof(a.first), null),
  ]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.ok(
    results.find((x) => x.status === "rejected").reason instanceof
      RegistryError,
  );
  const live = await Promise.all([a.session, other].map((s) => keys.list(s)));
  assert.equal(live.filter(Boolean).length, 1);
  assert.equal(live.find(Boolean).keys.length, 1);
});
