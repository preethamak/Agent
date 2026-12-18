import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, generateKeyPairSync } from "node:crypto";
import { resolve } from "node:path";
import { Registry } from "../packages/registry/index.ts";
const socket = resolve(".local/registry/socket");
const owner = () => randomBytes(32).toString("hex");
const db = new Registry(socket, "agent_test");
test.after(() => db.close());
const create = (w, name = "Atlas") => db.change(w, { action: "create", name });
test("Only one concurrent create succeeds per case-insensitive workspace name", async () => {
  const w = owner();
  const calls = await Promise.allSettled([create(w), create(w, "atlas")]);
  assert.equal(calls.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await db.list(w)).length, 1);
  assert.equal(
    calls.find((r) => r.status === "rejected").reason.message,
    "That name is already in use.",
  );
});
test("Separate workspaces cannot change each other", async () => {
  const a = owner(),
    b = owner();
  const id = await create(a);
  assert.deepEqual(await db.list(b), []);
  await assert.rejects(
    db.change(b, { id, version: 1, action: "suspend" }),
    /unavailable/,
  );
  assert.equal((await db.list(a))[0].enabled, true);
});
test("Stale changes fail without overwriting the new name", async () => {
  const w = owner(),
    id = await create(w);
  await db.change(w, { action: "rename", id, version: 1, name: "Atlas II" });
  await assert.rejects(
    db.change(w, { id, version: 1, action: "rename", name: "Older" }),
    /Refresh/,
  );
  assert.equal((await db.list(w))[0].name, "Atlas II");
});
test("Concurrent first visits reuse a subject, including after reopening the database", async () => {
  const id = await create(owner());
  const ids = await Promise.all(
    Array.from({ length: 8 }, () => db.subject(id, "one")),
  );
  assert.equal(new Set(ids).size, 1);
  assert.notEqual(ids[0], await db.subject(id, "two"));
  const second = new Registry(socket, "agent_test");
  try {
    assert.equal(await second.subject(id, "one"), ids[0]);
  } finally {
    await second.close();
  }
});
test("Suspension and installation revocation have separate lifecycles", async () => {
  const w = owner(),
    id = await create(w);
  const key = generateKeyPairSync("ed25519").publicKey.export({
    type: "spki",
    format: "pem",
  });
  const installation = await db.enroll(w, id, key, ["board", "unregistered"]);
  assert.equal(await db.installation(installation, "unregistered"), null);
  assert.equal(await db.installation(installation, "notes"), null);
  assert.equal((await db.installation(installation, "board")).agent, id);
  await db.change(w, { action: "suspend", version: 1, id });
  assert.equal(await db.installation(installation, "board"), null);
  await db.change(w, { action: "resume", version: 2, id });
  assert.equal((await db.installation(installation, "board")).agent, id);
  await assert.rejects(db.revoke(owner(), installation), /unavailable/);
  await db.revoke(w, installation);
  assert.equal(await db.installation(installation, "board"), null);
});
test("Invalid display names are rejected before insertion", async () => {
  const w = owner();
  for (const input of ["  ", "abc\nxy", "a".repeat(65)])
    await assert.rejects(create(w, input), /characters/);
  assert.deepEqual(await db.list(w), []);
});
