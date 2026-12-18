import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

export class Shelf {
  #db;
  constructor(file) {
    this.#db = new DatabaseSync(file);
    this.#db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
        credential TEXT UNIQUE, public_key BLOB, counter INTEGER,
        issuer TEXT, subject TEXT, UNIQUE(issuer,subject),
        CHECK (
          (kind='human' AND credential IS NOT NULL AND public_key IS NOT NULL AND counter IS NOT NULL
           AND issuer IS NULL AND subject IS NULL)
          OR
          (kind='agent' AND issuer IS NOT NULL AND subject IS NOT NULL
           AND credential IS NULL AND public_key IS NULL AND counter IS NULL)
        )
      ) STRICT;
      CREATE TABLE IF NOT EXISTS books (
        id INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id),
        title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
        finished INTEGER NOT NULL DEFAULT 0 CHECK(finished IN (0,1))
      ) STRICT;
      CREATE INDEX IF NOT EXISTS by_owner ON books(owner,id);
      CREATE TABLE IF NOT EXISTS account_links (
        id TEXT PRIMARY KEY,
        person TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
        agent TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
        CHECK(person<>agent)
      ) STRICT;
    `);
  }
  close() {
    this.#db.close();
  }
  createHuman(id, name, key) {
    return this.#db
      .prepare(
        `INSERT INTO accounts(id,kind,name,credential,public_key,counter)
    VALUES (?,'human',?,?,?,?) RETURNING id,kind,name`,
      )
      .get(id, name, key.id, key.publicKey, key.counter);
  }
  humanCredential(credential) {
    return this.#db
      .prepare(
        "SELECT id,public_key,counter FROM accounts WHERE kind='human' AND credential=?",
      )
      .get(credential);
  }
  authenticate(id, previous, counter) {
    return this.#db
      .prepare(
        `UPDATE accounts SET counter=? WHERE kind='human' AND id=? AND counter=?
      AND (? > counter OR (counter=0 AND ?=0)) RETURNING id,kind,name`,
      )
      .get(counter, id, previous, counter, counter);
  }
  // The website chooses a local display name. A personal account can use the
  // same name. Only the signed issuer and subject identify a returning agent.
  resolveAgent({ issuer, subject }) {
    return this.#db
      .prepare(
        `INSERT INTO accounts(id,kind,name,issuer,subject)
      VALUES (?,'agent','Reader',?,?) ON CONFLICT(issuer,subject)
      DO UPDATE SET subject=excluded.subject RETURNING id,kind,name`,
      )
      .get(randomUUID(), issuer, subject);
  }
  // This local association is never used to resolve a login or authorize a book.
  linkFor(owner) {
    return this.#db
      .prepare("SELECT id FROM account_links WHERE person=? OR agent=?")
      .get(owner, owner)?.id;
  }
  link(person, agent) {
    return (
      this.#db
        .prepare(
          `INSERT INTO account_links(id,person,agent)
      SELECT ?,p.id,a.id FROM accounts p,accounts a
      WHERE p.id=? AND p.kind='human' AND a.id=? AND a.kind='agent'
      ON CONFLICT DO NOTHING`,
        )
        .run(randomUUID(), person, agent).changes === 1
    );
  }
  unlink(owner, link) {
    return (
      this.#db
        .prepare(
          "DELETE FROM account_links WHERE id=? AND (person=? OR agent=?)",
        )
        .run(link, owner, owner).changes === 1
    );
  }
  books(owner) {
    return this.#db
      .prepare(
        "SELECT id,title,finished FROM books WHERE owner=? ORDER BY id DESC",
      )
      .all(owner);
  }
  add(owner, title) {
    this.#db
      .prepare("INSERT INTO books(owner,title) VALUES (?,?)")
      .run(owner, title);
  }
  mark(owner, id, finished) {
    return (
      this.#db
        .prepare("UPDATE books SET finished=? WHERE owner=? AND id=?")
        .run(finished ? 1 : 0, owner, id).changes === 1
    );
  }
}
