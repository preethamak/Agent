import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import {
  prepareTraffic,
  traffic,
  startGeneration,
  rememberFlow,
  claimFlow,
  finishFlow,
} from "../scripts/next/traffic.mjs";

const issuer = "https://issuer.example.org";
const callback = "https://site.example.org/auth/agent/callback";
function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE accounts(issuer TEXT);
  CREATE TABLE flows(hash TEXT PRIMARY KEY,tx TEXT NOT NULL,expires INTEGER);
  CREATE TABLE sessions(expires INTEGER);
  CREATE TABLE invitations(expires INTEGER);`);
  prepareTraffic(db);
  return db;
}
function start(db, id, generation = startGeneration(db, issuer, callback)) {
  return rememberFlow(
    db,
    "previous",
    id,
    { expires: Date.now() + 60000 },
    issuer,
    callback,
    generation,
  );
}
test("Draining blocks new attempts but keeps an outstanding exchange visible through completion", (t) => {
  const db = fixture(t);
  assert.equal(start(db, "first"), true);
  const generation = startGeneration(db, issuer, callback);
  assert.equal(traffic(db, "drain").attempts, 1);
  assert.equal(start(db, "new"), false);
  assert.ok(claimFlow(db, "first", issuer, callback));
  assert.equal(claimFlow(db, "first", issuer, callback), null);
  assert.equal(traffic(db).attempts, 1);
  assert.equal(finishFlow(db, "first", issuer), true);
  assert.equal(traffic(db).attempts, 0);
  traffic(db, "resume");
  assert.equal(start(db, "delayed", generation), false);
  assert.equal(start(db, "next"), true);
});
test("A paused site ends only agent state, even if the issuer replies after a resume", (t) => {
  const db = fixture(t);
  db.exec("CREATE TABLE personal(id INTEGER); INSERT INTO personal VALUES(1);");
  db.prepare("INSERT INTO sessions VALUES(?)").run(Date.now() + 30000);
  db.prepare("INSERT INTO invitations VALUES(?)").run(Date.now() + 30000);
  start(db, "claimed");
  start(db, "waiting");
  assert.ok(claimFlow(db, "claimed", issuer, callback));
  assert.deepEqual(
    { ...traffic(db, "pause") },
    {
      mode: "paused",
      issuer,
      callback,
      attempts: 0,
      sessions: 0,
      invitations: 0,
    },
  );
  assert.equal(traffic(db, "drain").mode, "paused");
  assert.equal(start(db, "blocked"), false);
  traffic(db, "resume");
  assert.equal(finishFlow(db, "claimed", issuer), false);
  assert.equal(claimFlow(db, "waiting", issuer, callback), null);
  assert.equal(db.prepare("SELECT id FROM personal").get().id, 1);
});
test("Each registration preserves its issuer and callback across pause, resume and upgrade", (t) => {
  const db = fixture(t);
  const next = "https://permanent.example.org";
  db.prepare("INSERT INTO accounts VALUES(?)").run(next);
  assert.equal(start(db, "wrong"), false);
  db.exec("DELETE FROM accounts");
  start(db, "one");
  assert.equal(claimFlow(db, "one", next, callback), null);
  assert.equal(claimFlow(db, "one", issuer, callback + "/other"), null);
  assert.ok(claimFlow(db, "one", issuer, callback));
  assert.equal(finishFlow(db, "one", next), false);
  traffic(db, "pause");
  prepareTraffic(db);
  traffic(db, "resume");
  assert.equal(startGeneration(db, next, callback), null);
  assert.equal(startGeneration(db, issuer, callback + "/other"), null);
});
