// Website-owned state for the single-server Node pilot. Keep .local outside web roots.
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

export function withAccountStore(operation) {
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
    constants.O_CREAT |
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
    db.exec(`PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS accounts(
        id TEXT PRIMARY KEY, issuer TEXT NOT NULL, subject TEXT NOT NULL,
        approved INTEGER NOT NULL DEFAULT 0, compact INTEGER NOT NULL DEFAULT 0,
        UNIQUE(issuer,subject));
      CREATE TABLE IF NOT EXISTS flows(
        hash TEXT PRIMARY KEY, tx TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS invitations(
      hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(
        hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);`);
    db.prepare("DELETE FROM invitations WHERE expires<=?").run(Date.now());
    db.prepare("DELETE FROM flows WHERE expires<=?").run(Date.now());
    db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
    return operation(db);
  } finally {
    db.close();
  }
}

export function enter({ issuer, subject }, session) {
  return withAccountStore((db) => {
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
    return row;
  });
}
