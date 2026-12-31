import { prepareTraffic, finishFlow } from "./traffic.mjs";
// Website-owned state for the single-server Node pilot. Keep .local outside web roots.
import { prepareOutbox, enqueue } from "./outbox.mjs";
import { prepareUsage, countWrite } from "./usage.mjs";
import { DatabaseSync } from "node:sqlite";
import { lstatSync, closeSync, openSync, constants } from "node:fs";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const clientId = process.env.AGENT_CLIENT_ID;
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");

// Public correlation only. A website owner must decide membership independently.
export const reviewCode = (hash) =>
  digest("review:" + hash)
    .slice(0, 12)
    .toUpperCase();

export function withAccountStore(operation, { existingOnly = false } = {}) {
  if (!uuid.test(clientId)) throw Error("Missing client ID");
  const directory = join(".local", "websites", clientId);
  for (const path of [".local", ".local/websites", directory]) {
    const info = lstatSync(path);
    if (
      !info.isDirectory() ||
      info.uid !== process.getuid() ||
      info.mode & 0o077
    )
      throw Error("Private storage required");
  }
  const filename = join(directory, "accounts.sqlite");
  const fd = openSync(
    filename,
    (existingOnly ? 0 : constants.O_CREAT) |
      constants.O_RDWR |
      constants.O_NOFOLLOW |
      constants.O_NONBLOCK,
    0o600,
  );
  closeSync(fd);
  const info = lstatSync(filename);
  if (
    !info.isFile() ||
    info.nlink !== 1 ||
    info.uid !== process.getuid() ||
    info.mode & 0o077
  )
    throw Error("Private database required");
  const db = new DatabaseSync(filename);
  try {
    db.exec("PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON;");
    // A cutover must never initialize, migrate or sweep a different registration.
    if (existingOnly) return operation(db);
    db.exec(`
      CREATE TABLE IF NOT EXISTS accounts(
        id TEXT PRIMARY KEY, issuer TEXT NOT NULL, subject TEXT NOT NULL,
        approved INTEGER NOT NULL DEFAULT 0, compact INTEGER NOT NULL DEFAULT 0,
        UNIQUE(issuer,subject));
      CREATE TABLE IF NOT EXISTS activity(
        id INTEGER PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), action TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS account_activity ON activity(account,id DESC);
      CREATE TABLE IF NOT EXISTS flows(
        hash TEXT PRIMARY KEY, tx TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS invitations(
      hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(
        hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);`);
    db.exec(`CREATE TABLE IF NOT EXISTS review_members(
      account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS change_requests(
      id TEXT PRIMARY KEY, account TEXT NOT NULL UNIQUE REFERENCES review_members(account) ON DELETE CASCADE,
      session_hash TEXT NOT NULL REFERENCES sessions(hash) ON DELETE CASCADE,
      compact INTEGER NOT NULL CHECK(compact IN(0,1)), expires INTEGER NOT NULL);`);
    prepareTraffic(db);
    prepareUsage(db);
    prepareOutbox(db);
    // Existing approved accounts had permission to edit before roles were added.
    if (
      !db
        .prepare(
          "SELECT 1 FROM pragma_table_info('accounts') WHERE name='can_edit'",
        )
        .get()
    ) {
      db.exec("BEGIN IMMEDIATE");
      if (
        !db
          .prepare(
            "SELECT 1 FROM pragma_table_info('accounts') WHERE name='can_edit'",
          )
          .get()
      ) {
        db.exec(
          "ALTER TABLE accounts ADD COLUMN can_edit INTEGER NOT NULL DEFAULT 0 CHECK(can_edit IN(0,1)); UPDATE accounts SET can_edit=1 WHERE approved=1;",
        );
      }
      db.exec("COMMIT");
    }
    db.prepare("DELETE FROM invitations WHERE expires<=?").run(Date.now());
    db.prepare("DELETE FROM flows WHERE expires<=?").run(Date.now());
    db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
    db.prepare("DELETE FROM change_requests WHERE expires<=?").run(Date.now());
    return operation(db);
  } finally {
    db.close();
  }
}

// Store site-local actions only. Keep the newest 100 per account.
export function record(db, account, action) {
  const now = Date.now();
  enqueue(db, account, action, now);
  db.prepare("INSERT INTO activity(account,action,at) VALUES(?,?,?)").run(
    account,
    action,
    now,
  );
  db.prepare(
    "DELETE FROM activity WHERE account=? AND id <= (SELECT id FROM activity WHERE account=? ORDER BY id DESC LIMIT 1 OFFSET 100)",
  ).run(account, account);
}

export function enter({ issuer, subject }, session, flow) {
  return withAccountStore((db) => {
    db.exec("BEGIN IMMEDIATE");
    if (!finishFlow(db, flow, issuer)) {
      db.exec("ROLLBACK");
      return null;
    }
    const row = db
      .prepare(
        `INSERT INTO accounts(id,issuer,subject) VALUES(?,?,?)
     ON CONFLICT (issuer,subject) DO UPDATE SET issuer=excluded.issuer
     RETURNING id,approved`,
      )
      .get(randomUUID(), issuer, subject);
    if (row.approved)
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
        digest(session),
        row.id,
        Date.now() + 900000,
      );
    else
      db.prepare("INSERT INTO invitations VALUES(?,?,?)").run(
        digest(session),
        row.id,
        Date.now() + 900000,
      );
    record(db, row.id, row.approved ? "sign-in" : "requested");
    db.exec("COMMIT");
    return row;
  });
}

// Both the page and the write path read the current permissions from the site.
export function activeAccount(db, session, issuer, callback, now) {
  return db
    .prepare(
      `SELECT a.id,a.compact,a.can_edit,s.expires,
    r.account IS NOT NULL AS requester,c.id AS request,c.compact AS proposed
    FROM accounts a JOIN sessions s ON s.account=a.id
    LEFT JOIN review_members r ON r.account=a.id
    LEFT JOIN change_requests c ON c.account=r.account AND c.expires>?
    WHERE s.hash=? AND s.expires>? AND a.approved=1 AND a.issuer=? AND EXISTS
    (SELECT 1 FROM agent_traffic WHERE mode!='paused' AND issuer=a.issuer AND callback=?)`,
    )
    .get(now, session, now, issuer, callback);
}

function applyLayout(db, account, compact, now) {
  const limited = countWrite(db, account, now);
  if (limited) return { status: "limited", ...limited };
  db.prepare("UPDATE accounts SET compact=? WHERE id=?").run(
    Number(compact),
    account,
  );
  record(db, account, "layout-changed");
  return { status: "saved" };
}

// A proposal must never turn into a direct write if the role changes mid-visit.
export function saveLayout(
  session,
  compact,
  issuer,
  callback,
  propose = false,
) {
  return withAccountStore((db) => {
    db.exec("BEGIN IMMEDIATE");
    const now = Date.now();
    const row = activeAccount(db, session, issuer, callback, now);
    if (!row || !(propose ? row.requester : row.can_edit)) {
      db.exec("ROLLBACK");
      return { status: "forbidden" };
    }
    if (propose) {
      if (!row.request) {
        db.prepare(
          "DELETE FROM change_requests WHERE account=? AND expires<=?",
        ).run(row.id, now);
        db.prepare(
          "INSERT INTO change_requests(id,account,session_hash,compact,expires) VALUES(?,?,?,?,?)",
        ).run(
          randomUUID(),
          row.id,
          session,
          Number(compact),
          Math.min(now + 300000, row.expires),
        );
        record(db, row.id, "change-requested");
      }
      db.exec("COMMIT");
      return { status: "pending" };
    }
    const result = applyLayout(db, row.id, compact, now);
    db.exec("COMMIT");
    return result;
  });
}

// Only the website owner's command line calls this. Decide exactly one proposal.
export function decide(db, account, id, decision) {
  if (!["accept", "deny"].includes(decision)) throw Error("Invalid decision");
  db.exec("BEGIN IMMEDIATE");
  const now = Date.now();
  const proposal = db
    .prepare(
      `SELECT c.compact FROM change_requests c
    JOIN review_members r ON c.account=r.account
    JOIN sessions s ON s.hash=c.session_hash AND s.account=c.account
    JOIN accounts a ON a.id=c.account
    JOIN agent_traffic t ON t.issuer=a.issuer AND t.mode!='paused'
    WHERE c.id=? AND c.account=? AND c.expires>? AND s.expires>? AND a.approved=1 AND a.can_edit=0`,
    )
    .get(id, account, now, now);
  if (!proposal) {
    db.exec("ROLLBACK");
    return { status: "unavailable" };
  }
  db.prepare("DELETE FROM change_requests WHERE id=?").run(id);
  const result =
    decision === "deny"
      ? { status: "denied" }
      : applyLayout(db, account, proposal.compact, now);
  record(
    db,
    account,
    result.status === "saved"
      ? "change-approved"
      : result.status === "limited"
        ? "change-limited"
        : "change-rejected",
  );
  db.exec("COMMIT");
  return result;
}
