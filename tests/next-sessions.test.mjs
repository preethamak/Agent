import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  startGeneration,
  rememberFlow,
  claimFlow,
} from "../scripts/next/traffic.mjs";

const cli = fileURLToPath(
  new URL("../scripts/next/members.mjs", import.meta.url),
);
const issuer = "https://issuer.example";
const callback = "https://site.example/callback";

test("local SQLite site with synthetic issuer results", async (t) => {
  const cwd = process.cwd();
  const tmp = mkdtempSync(join(tmpdir(), "agent-site-"));
  const original = process.env.AGENT_CLIENT_ID;
  t.after(() => {
    process.chdir(cwd);
    rmSync(tmp, { recursive: true, force: true });
    if (original === undefined) delete process.env.AGENT_CLIENT_ID;
    else process.env.AGENT_CLIENT_ID = original;
  });
  process.chdir(tmp);
  const client = (process.env.AGENT_CLIENT_ID = randomUUID());
  mkdirSync(join(".local", "websites", client), {
    recursive: true,
    mode: 0o700,
  });
  const {
    enter,
    withAccountStore: store,
    digest,
    saveLayout,
  } = await import("../scripts/next/store.mjs");
  function run(status, ...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      encoding: "utf8",
    });
    assert.equal(result.status, status, result.stderr);
    return result.stdout.trim();
  }
  const list = (id) => JSON.parse(run(0, "sessions", id));
  function start() {
    const flow = randomUUID();
    store((db) => {
      const gen = startGeneration(db, issuer, callback);
      const tx = { expires: Date.now() + 120000 };
      assert.ok(rememberFlow(db, "", flow, tx, issuer, callback, gen));
      assert.deepEqual(claimFlow(db, flow, issuer, callback), tx);
    });
    return flow;
  }
  const visit = (subject, key) => enter({ issuer, subject }, key, start());
  const check = (code) => run(code, "traffic", "check-paused");
  const cut = (status, action, from = issuer, to = callback) =>
    JSON.parse(run(status, "cutover", action, from, to));
  run(1, "cutover", "status", issuer, callback);
  assert.equal(
    existsSync(join(".local", "websites", client, "accounts.sqlite")),
    false,
  );
  run(0, "traffic", "pause");
  check(2);
  run(0, "traffic", "resume");
  const a = visit("a", randomUUID()).id;
  const b = visit("b", randomUUID()).id;
  run(0, "requester", a);
  run(0, "approve", b);
  const one = randomUUID(),
    two = randomUUID();
  await t.test("returning sessions have stable, opaque references", () => {
    assert.equal(visit("a", one).id, a);
    const [first] = list(a);
    assert.match(first.reference, /^[a-f0-9]{24}$/);
    assert.ok(Date.parse(first.expires) > Date.now());
    assert.equal(visit("a", two).id, a);
    visit("b", randomUUID());
    assert.equal(list(a).length, 2);
    assert.deepEqual(list(a)[0], first);
    const output = run(0, "sessions", a);
    for (const value of [one, two, digest(one), digest(two)])
      assert.ok(!output.includes(value));
  });
  await t.test(
    "ending one session cancels only its proposal and logs once",
    () => {
      const propose = (key) =>
        saveLayout(digest(key), true, issuer, callback, true).status;
      assert.equal(propose(one), "pending");
      const ref = list(a)[0].reference;
      run(2, "end-session", b, ref);
      run(2, "end-session", a, ref.slice(0, 6));
      assert.equal(list(a).length, 2);
      run(0, "end-session", a, ref);
      run(2, "end-session", a, ref);
      assert.equal(propose(one), "forbidden");
      assert.equal(list(b).length, 1);
      assert.equal(list(a).length, 1);
      store((db) => {
        assert.equal(
          db.prepare("SELECT count(*) n FROM change_requests").get().n,
          0,
        );
        assert.equal(
          db
            .prepare(
              "SELECT count(*) n FROM activity WHERE action='end-session'",
            )
            .get().n,
          1,
        );
      });
      assert.equal(propose(two), "pending");
    },
  );
  await t.test(
    "cutover checks the exact registration and lets a pending callback finish",
    () => {
      const flow = start();
      const count = list(a).length;
      assert.ok(count > 0);
      assert.equal(
        cut(2, "drain", "https://other.example").blocked,
        "registration_mismatch",
      );
      assert.equal(cut(2, "pause").blocked, "drain_first");
      assert.equal(cut(0, "status").mode, "open");
      assert.equal(cut(0, "drain").attempts, 1);
      assert.equal(cut(2, "pause").blocked, "attempts_pending");
      assert.equal(list(a).length, count);
      assert.equal(enter({ issuer, subject: "a" }, randomUUID(), flow).id, a);
      assert.equal(
        cut(2, "pause", issuer, callback + "/other").blocked,
        "registration_mismatch",
      );
      assert.equal(list(a).length, count + 1);
      assert.equal(cut(0, "pause").pausedAndClear, true);
      assert.equal(
        cut(2, "check-paused", "https://other.example").blocked,
        "registration_mismatch",
      );
      assert.equal(
        cut(2, "resume", issuer, callback + "/other").blocked,
        "registration_mismatch",
      );
      assert.equal(cut(0, "check-paused").pausedAndClear, true);
      assert.equal(cut(0, "resume").mode, "open");
      assert.equal(list(a).length, 0);
      assert.equal(visit("a", randomUUID()).id, a);
    },
  );
  await t.test("drain, pause and rollback require a fresh sign-in", () => {
    const flow = start();
    check(2);
    run(0, "traffic", "drain");
    check(2);
    run(0, "traffic", "pause");
    check(0);
    run(0, "traffic", "resume");
    check(2);
    assert.equal(list(a).length + list(b).length, 0);
    assert.ok(!enter({ issuer, subject: "a" }, randomUUID(), flow)?.approved);
    assert.equal(visit("a", randomUUID()).id, a);
    assert.equal(list(a).length, 1);
    run(0, "revoke", a);
    assert.equal(list(a).length, 0);
  });
});
