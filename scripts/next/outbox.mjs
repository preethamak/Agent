import { createHash, createHmac, randomUUID } from "node:crypto";
const retention = 7 * 86400000;
const delays = [60, 300, 1800, 7200, 43200];

export function prepareOutbox(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS webhook_settings(
    slot INTEGER PRIMARY KEY CHECK(slot=1), destination TEXT, enabled INTEGER NOT NULL DEFAULT 0,
    dropped INTEGER NOT NULL DEFAULT 0);
  INSERT OR IGNORE INTO webhook_settings(slot) VALUES(1);
  CREATE TABLE IF NOT EXISTS webhook_queue(
    id TEXT PRIMARY KEY, account TEXT NOT NULL, action TEXT NOT NULL, created INTEGER NOT NULL,
    due INTEGER, attempts INTEGER NOT NULL DEFAULT 0, lease TEXT);
  CREATE INDEX IF NOT EXISTS webhook_due ON webhook_queue(due);`);
}

function prune(db, now) {
  const expired = db
    .prepare("DELETE FROM webhook_queue WHERE created<=?")
    .run(now - retention);
  if (expired.changes)
    db.prepare("UPDATE webhook_settings SET dropped=dropped+?").run(
      expired.changes,
    );
}

// Called inside the same transaction as the change. No network work in a request.
export function enqueue(db, account, action, now) {
  if (!db.prepare("SELECT enabled FROM webhook_settings").get().enabled) return;
  prune(db, now);
  if (db.prepare("SELECT count(*) AS n FROM webhook_queue").get().n >= 1000) {
    db.exec("UPDATE webhook_settings SET dropped=dropped+1");
    return;
  }
  db.prepare(
    "INSERT INTO webhook_queue(id,account,action,created,due) VALUES(?,?,?,?,?)",
  ).run(randomUUID(), account, action, now, now);
}

function config(env) {
  const url = new URL(env.AGENT_WEBHOOK_URL);
  const secret = env.AGENT_WEBHOOK_SECRET;
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^[0-9a-f]{64}$/i.test(secret)
  )
    throw Error("Invalid webhook settings");
  return {
    url: url.href,
    destination: createHash("sha256").update(url.href).digest("hex"),
    key: Buffer.from(secret, "hex"),
  };
}

export function manage(db, op, env, now = Date.now()) {
  db.exec("BEGIN IMMEDIATE");
  prune(db, now);
  if (op === "enable") {
    const { destination } = config(env);
    const updated = db
      .prepare(
        `UPDATE webhook_settings SET enabled=1,destination=?
      WHERE destination=? OR NOT EXISTS(SELECT 1 FROM webhook_queue)`,
      )
      .run(destination, destination);
    if (!updated.changes) throw Error("Another destination has pending events");
  } else if (op === "pause") db.exec("UPDATE webhook_settings SET enabled=0");
  else if (op === "retry")
    db.prepare(
      "UPDATE webhook_queue SET due=?,attempts=0,lease=NULL WHERE due IS NULL",
    ).run(now);
  else if (op !== "status") throw Error("Unknown operation");
  const status = db
    .prepare(
      `SELECT enabled,dropped,
    (SELECT count(*) FROM webhook_queue WHERE due IS NOT NULL) AS queued,
    (SELECT count(*) FROM webhook_queue WHERE due IS NULL) AS failed FROM webhook_settings`,
    )
    .get();
  db.exec("COMMIT");
  return status;
}

function claim(db, destination, now) {
  db.exec("BEGIN IMMEDIATE");
  if (
    !db
      .prepare(
        "SELECT 1 FROM webhook_settings WHERE enabled=1 AND destination=?",
      )
      .get(destination)
  )
    throw Error("Destination unavailable");
  prune(db, now);
  const row = db
    .prepare(
      `UPDATE webhook_queue SET lease=?,due=?
    WHERE id=(SELECT id FROM webhook_queue WHERE due<=? ORDER BY due,rowid LIMIT 1)
    RETURNING *`,
    )
    .get(randomUUID(), now + 30000, now);
  db.exec("COMMIT");
  return row;
}

// A crash after receipt can cause redelivery. Receivers deduplicate by event ID.
export async function deliver(store, env, send = fetch, clock = Date.now) {
  const { url, destination, key } = config(env);
  const result = { delivered: 0, postponed: 0, failed: 0 };
  for (let n = 0; n < 10; n++) {
    const row = store((db) => claim(db, destination, clock()));
    if (!row) break;
    const timestamp = String(Math.floor(clock() / 1000));
    const body = JSON.stringify({
      id: row.id,
      type: row.action,
      account: row.account,
      at: new Date(row.created).toISOString(),
    });
    const signature = createHmac("sha256", key)
      .update(timestamp + "." + body)
      .digest("hex");
    let ok = false;
    try {
      const response = await send(url, {
        method: "POST",
        body,
        redirect: "error",
        signal: AbortSignal.timeout(4000),
        headers: {
          "content-type": "application/json",
          "agent-timestamp": timestamp,
          "agent-signature": "v1=" + signature,
        },
      });
      ok = response.ok;
      await response.body?.cancel();
    } catch {
      /* Do not log endpoint details or receiver responses. */
    }
    const delay = delays[row.attempts];
    const change = store((db) =>
      ok
        ? db
            .prepare("DELETE FROM webhook_queue WHERE id=? AND lease=?")
            .run(row.id, row.lease)
        : db
            .prepare(
              "UPDATE webhook_queue SET lease=NULL,attempts=attempts+1,due=? WHERE id=? AND lease=?",
            )
            .run(delay ? clock() + 1000 * delay : null, row.id, row.lease),
    );
    if (change.changes)
      result[ok ? "delivered" : delay ? "postponed" : "failed"]++;
  }
  return result;
}
