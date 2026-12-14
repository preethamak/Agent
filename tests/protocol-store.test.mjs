import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { Registry } from "@agent/registry";
import { protocolStore } from "../apps/issuer/protocol-store.mjs";

const db = new Registry(resolve(".local/registry/socket"), "agent_test");
after(() => db.close());
const secret = randomBytes(32);
const store = () => protocolStore(db, secret);
const invalid = (error) => error.error === "invalid_grant";

test("A second issuer can find session and user-code indexes while a different storage key cannot", async (t) => {
  const id = randomUUID(),
    uid = randomUUID(),
    userCode = randomUUID();
  const session = store().adapter("Session");
  const device = store().adapter("DeviceCode");
  t.after(async () => {
    await session.destroy(id);
    await device.destroy(id);
  });
  await session.upsert(id, { uid, value: 1 }, 60);
  await session.upsert(id, { uid, value: 2 }, 60);
  await device.upsert(id, { userCode }, 60);
  const reloaded = store();
  assert.ok(store().cookieKey === reloaded.cookieKey);
  assert.deepEqual(await reloaded.adapter("Session").findByUid(uid), {
    uid,
    value: 2,
  });
  assert.deepEqual(
    await reloaded.adapter("DeviceCode").findByUserCode(userCode),
    { userCode },
  );
  assert.equal(
    await protocolStore(db, randomBytes(32)).adapter("Session").find(id),
    undefined,
  );
  await session.destroy(id);
  assert.equal(await session.findByUid(uid), undefined);
  assert.deepEqual(await device.find(id), { userCode });
});

test("Competing workers consume a live code once and cannot replace the consumed record", async (t) => {
  const id = randomUUID(),
    codes = store().adapter("AuthorizationCode");
  t.after(() => codes.destroy(id));
  await codes.upsert(id, { test: true }, 60);
  const results = await Promise.allSettled(
    Array.from({ length: 8 }, () =>
      store().adapter("AuthorizationCode").consume(id),
    ),
  );
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  for (const result of results)
    if (result.status === "rejected") assert.ok(invalid(result.reason));
  assert.equal(typeof (await codes.find(id)).consumed, "number");
  await assert.rejects(codes.upsert(id, { test: true }, 60), invalid);
});

test("Only one issuer can finish a challenge or reserve a client assertion identifier", async (t) => {
  const uid = randomUUID(),
    id = randomUUID();
  t.after(async () => {
    await store().adapter("AgentChallenge").destroy(uid);
    await store().adapter("ReplayDetection").destroy(id);
  });
  await store().remember(uid, { value: 1 });
  const completions = await Promise.all([store().take(uid), store().take(uid)]);
  assert.deepEqual(completions.filter(Boolean), [{ value: 1 }]);
  await assert.rejects(store().remember(uid, { value: 2 }), invalid);
  const attempts = await Promise.allSettled(
    [store(), store()].map((s) =>
      s.adapter("ReplayDetection").upsert(id, {}, 30),
    ),
  );
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(invalid(attempts.find((r) => r.status === "rejected").reason));
});

test("Revoking a grant clears its children and binding but leaves an independent grant usable", async (t) => {
  const a = randomUUID(),
    b = randomUUID();
  const state = store(),
    grants = state.adapter("Grant"),
    access = state.adapter("AccessToken"),
    codes = state.adapter("AuthorizationCode");
  t.after(async () => {
    await grants.destroy(a);
    await grants.destroy(b);
  });
  for (const id of [a, b]) {
    await grants.upsert(id, {}, 300);
    await state.bind(id, "fixture");
    await codes.upsert(id, { grantId: id }, 60);
    await access.upsert(id, { grantId: id }, 120);
  }
  assert.equal(await store().installation(a), "fixture");
  await access.revokeByGrantId(a);
  for (const records of [grants, access, codes]) {
    assert.equal(await records.find(a), undefined);
    assert.ok(await records.find(b));
  }
  assert.equal(await state.installation(a), undefined);
  assert.equal(await state.installation(b), "fixture");
  await assert.rejects(
    access.upsert(randomUUID(), { grantId: a }, 120),
    invalid,
  );
});

test("Expiry blocks lookup and consumption before cleanup and the database holds only sealed payloads", async (t) => {
  const model = "StorageTest-" + randomUUID(),
    id = randomUUID(),
    marker = randomUUID();
  const records = store().adapter(model);
  t.after(() => records.destroy(id));
  const row = async () =>
    db.transaction(
      async (sql) =>
        (
          await sql.query(
            "SELECT record_id,sealed FROM issuer_records WHERE model=$1",
            [model],
          )
        ).rows[0],
    );
  await assert.rejects(records.upsert(id, {}), /expiry/);
  await records.upsert(id, { marker }, 60);
  const stored = await row();
  assert.ok(!stored.sealed.includes(marker) && !stored.record_id.includes(id));
  assert.deepEqual(await records.find(id), { marker });
  await db.transaction((sql) =>
    sql.query(
      "UPDATE issuer_records SET expires_at=clock_timestamp()-interval '1 second' WHERE model=$1",
      [model],
    ),
  );
  assert.equal(await records.find(id), undefined);
  await assert.rejects(records.consume(id), invalid);
  await store().prune();
  assert.equal(await row(), undefined);
});
