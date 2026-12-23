import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  prepareUsage,
  policy,
  changeLimits,
  countWrite,
  report,
  estimate,
} from "../scripts/next/usage.mjs";

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(
    "CREATE TABLE accounts(id TEXT PRIMARY KEY); INSERT INTO accounts VALUES('alice'),('bob')",
  );
  prepareUsage(db);
  return db;
}

test("Limits cover all writes by one account, count only accepted units and reset on UTC boundaries", (t) => {
  const db = fixture(t);
  const start = Date.parse("2026-12-31T23:58:58.001Z");
  assert.deepEqual(policy(db, "alice"), { perMinute: 30, perMonth: null });
  changeLimits(db, "alice", "1", "2");
  assert.equal(countWrite(db, "alice", start), null);
  assert.deepEqual(countWrite(db, "alice", start), {
    period: "minute",
    retry: 2,
  });
  assert.equal(countWrite(db, "bob", start), null);
  assert.equal(countWrite(db, "alice", start + 2000), null);
  assert.deepEqual(countWrite(db, "alice", start + 3000), {
    period: "month",
    retry: 59,
  });
  assert.equal(countWrite(db, "alice", start + 62000), null);
  const before = report(db, "test-site", "2026-12");
  assert.deepEqual(before, {
    format: "agent-usage-v1",
    client: "test-site",
    month: "2026-12",
    active: 2,
    writes: 3,
    blocked: 2,
  });
  assert.deepEqual(estimate(before, "INR", "7"), {
    month: "2026-12",
    currency: "INR",
    writes: 3,
    minorPerWrite: 7,
    estimatedMinor: "21",
    charged: false,
  });
  assert.equal(report(db, "test-site", "2027-01").writes, 1);
  changeLimits(db, "alice", "2", "off");
  assert.equal(countWrite(db, "alice", start + 62000), null);
  assert.equal(countWrite(db, "alice", start + 62000).period, "minute");
});
test("Rolled back actions are free, bad inputs fail and the last thirteen supported months persist", (t) => {
  const db = fixture(t);
  for (const value of ["-1", "0", "1.5", "1e5", "1000000000", "2x", ""]) {
    assert.throws(() => changeLimits(db, "alice", value, "off"));
    assert.throws(() => changeLimits(db, "alice", "1", value));
  }
  assert.throws(() => report(db, "site", "2027-13"));
  assert.throws(() => estimate({ writes: 1 }, "INR", "1.5"));
  db.exec("BEGIN IMMEDIATE");
  countWrite(db, "alice", Date.UTC(2026, 0, 1));
  db.exec("ROLLBACK");
  assert.equal(report(db, "site", "2026-01").writes, 0);
  for (let i = 0; i < 14; i++) countWrite(db, "alice", Date.UTC(2026, i, 1));
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM monthly_usage").get().n,
    13,
  );
  assert.equal(report(db, "site", "2026-02").writes, 1);
});
