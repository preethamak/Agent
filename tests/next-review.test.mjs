import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

const issuer = "https://issuer.example";
const callback = "https://site.example/auth/agent/callback";
const client = randomUUID();
const account = randomUUID();
const second = randomUUID();
const session = randomUUID();
const cli = join(import.meta.dirname, "../scripts/next/members.mjs");

async function setup(t) {
  const root = process.cwd();
  const previous = process.env.AGENT_CLIENT_ID;
  const dir = mkdtempSync(join(tmpdir(), "agent-owner-"));
  t.after(() => {
    process.chdir(root);
    if (previous) process.env.AGENT_CLIENT_ID = previous;
    else delete process.env.AGENT_CLIENT_ID;
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  process.env.AGENT_CLIENT_ID = client;
  mkdirSync(join(".local", "websites", client), {
    recursive: true,
    mode: 0o700,
  });
  const {
    withAccountStore: store,
    saveLayout,
    decide,
  } = await import("../scripts/next/store.mjs");
  const owner = (...args) =>
    execFileSync(process.execPath, [cli, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  store((db) => {
    db.prepare("UPDATE agent_traffic SET issuer=?,callback=?").run(
      issuer,
      callback,
    );
    for (const id of [account, second])
      db.prepare(
        "INSERT INTO accounts(id,issuer,subject,approved) VALUES (?,?,?,1)",
      ).run(id, issuer, randomUUID());
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
      session,
      account,
      Date.now() + 600000,
    );
  });
  owner("requester", account);
  return {
    store,
    owner,
    request: (compact = true) =>
      saveLayout(session, compact, issuer, callback, true),
    save: () => saveLayout(session, true, issuer, callback),
    pending: () => JSON.parse(owner("requests")),
    apply: (id, who = account) =>
      store((db) => decide(db, who, id, "accept")).status,
    layout: () =>
      store(
        (db) =>
          db.prepare("SELECT compact FROM accounts WHERE id=?").get(account)
            .compact,
      ),
  };
}

test("Owner review is bound to the account, payload and one decision. Only an applied change consumes quota", async (t) => {
  const { owner, request, save, pending, apply, layout } = await setup(t);
  assert.equal(save().status, "forbidden");
  assert.equal(request().status, "pending");
  const [first] = pending();
  assert.deepEqual(Object.keys(first).sort(), [
    "account",
    "expires",
    "id",
    "layout",
  ]);
  assert.equal(first.layout, "compact");
  assert.ok(Date.parse(first.expires) <= Date.now() + 300000);
  assert.equal(request(false).status, "pending");
  assert.deepEqual(pending(), [first]);
  assert.equal(apply(first.id, second), "unavailable");
  assert.equal(apply(randomUUID()), "unavailable");
  assert.equal(layout(), 0);
  assert.equal(apply(first.id), "saved");
  assert.equal(apply(first.id), "unavailable");
  assert.equal(layout(), 1);
  assert.equal(request(false).status, "pending");
  owner("limits", account, "10", "1");
  assert.equal(apply(pending()[0].id), "limited");
  assert.equal(layout(), 1);
  assert.deepEqual(pending(), []);
  const report = JSON.parse(owner("report"));
  assert.equal(report.writes, 1);
  assert.equal(report.blocked, 1);
  const history = owner("history", account);
  for (const action of [
    "change-requested",
    "change-approved",
    "change-limited",
    "layout-changed",
  ])
    assert.ok(history.includes(action));
});

for (const end of [
  "request expiry",
  "session expiry",
  "viewer",
  "approve",
  "revoke",
  "end-sessions",
  "pause",
]) {
  test("Requests cannot be approved after " + end, async (t) => {
    const { request, owner, store, apply, pending, layout } = await setup(t);
    request();
    const [{ id }] = pending();
    if (end === "request expiry")
      store((db) => db.exec("UPDATE change_requests SET expires=1"));
    else if (end === "session expiry")
      store((db) => db.exec("UPDATE sessions SET expires=1"));
    else if (end === "pause") {
      owner("traffic", "pause");
      owner("traffic", "resume");
    } else owner(end, account);
    assert.equal(apply(id), "unavailable");
    assert.deepEqual(pending(), []);
    if (end === "approve") assert.equal(request().status, "forbidden");
    assert.equal(layout(), 0);
    assert.equal(JSON.parse(owner("report")).writes, 0);
  });
}
