// One database per registered client. Keep a claim until the token exchange finishes.
export function prepareTraffic(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS agent_traffic (
    singleton INTEGER PRIMARY KEY CHECK (singleton=1),
    mode TEXT NOT NULL DEFAULT 'open' CHECK (mode IN ('open','draining','paused')),
    generation INTEGER NOT NULL DEFAULT 0, issuer TEXT, callback TEXT);`);
  if (db.prepare("SELECT 1 FROM agent_traffic").get()) return;
  db.exec("BEGIN IMMEDIATE");
  // Older templates recorded no callback for temporary sign-in state.
  if (
    db.prepare("INSERT OR IGNORE INTO agent_traffic(singleton) VALUES(1)").run()
      .changes
  )
    db.exec(
      "DELETE FROM flows; DELETE FROM invitations; DELETE FROM sessions;",
    );
  db.exec("COMMIT");
}

export function traffic(db, action = "status", expected) {
  if (!["status", "drain", "pause", "resume"].includes(action))
    throw Error("Unknown traffic command");
  db.exec("BEGIN IMMEDIATE");
  if (expected) {
    // Match and transition under the same write lock as rememberFlow and claimFlow.
    const row = db
      .prepare(
        "SELECT mode FROM agent_traffic WHERE singleton=1 AND issuer=? AND callback=?",
      )
      .get(expected.issuer, expected.callback);
    let blocked;
    if (!row) blocked = "registration_mismatch";
    else if (action === "drain" && row.mode === "paused")
      blocked = "already_paused";
    else if (action === "pause" && row.mode === "open") blocked = "drain_first";
    else if (
      action === "pause" &&
      db.prepare("SELECT 1 FROM flows WHERE expires>? LIMIT 1").get(Date.now())
    )
      blocked = "attempts_pending";
    if (blocked) {
      db.exec("ROLLBACK");
      return { blocked };
    }
  }
  if (action === "pause") {
    db.exec(`UPDATE agent_traffic SET mode='paused',generation=generation+1;
      DELETE FROM flows; DELETE FROM invitations; DELETE FROM sessions;`);
  } else if (action === "drain") {
    db.exec(
      "UPDATE agent_traffic SET mode='draining',generation=generation+1 WHERE mode='open'",
    );
  } else if (action === "resume") {
    db.exec("UPDATE agent_traffic SET mode='open' WHERE mode<>'open'");
  }
  const status = db
    .prepare(
      `SELECT mode,issuer,callback,
    (SELECT count(*) FROM flows WHERE expires>?) AS attempts,
    (SELECT count(*) FROM sessions WHERE expires>?) AS sessions,
    (SELECT count(*) FROM invitations WHERE expires>?) AS invitations
    FROM agent_traffic`,
    )
    .get(...Array(3).fill(Date.now()));
  db.exec("COMMIT");
  return status;
}

function compatible(row, issuer, callback) {
  return (
    row.issuer === null || (row.issuer === issuer && row.callback === callback)
  );
}

export function startGeneration(db, issuer, callback) {
  const row = db.prepare("SELECT * FROM agent_traffic").get();
  return row.mode === "open" && compatible(row, issuer, callback)
    ? row.generation
    : null;
}

export function rememberFlow(
  db,
  previous,
  hash,
  transaction,
  issuer,
  callback,
  generation,
) {
  db.exec("BEGIN IMMEDIATE");
  if (
    generation === null ||
    startGeneration(db, issuer, callback) !== generation ||
    (db.prepare("SELECT 1 FROM agent_traffic WHERE issuer IS NULL").get() &&
      db
        .prepare("SELECT 1 FROM accounts WHERE issuer IS NOT ? LIMIT 1")
        .get(issuer))
  ) {
    db.exec("ROLLBACK");
    return false;
  }
  db.prepare(
    "UPDATE agent_traffic SET issuer=?,callback=? WHERE issuer IS NULL",
  ).run(issuer, callback);
  db.prepare("DELETE FROM flows WHERE hash=? AND tx<>''").run(previous);
  db.prepare("INSERT INTO flows(hash,tx,expires) VALUES(?,?,?)").run(
    hash,
    JSON.stringify({ issuer, callback, transaction }),
    transaction.expires,
  );
  db.exec("COMMIT");
  return true;
}

export function claimFlow(db, hash, issuer, callback) {
  db.exec("BEGIN IMMEDIATE");
  const row = db
    .prepare(
      `SELECT tx FROM flows WHERE hash=? AND expires>? AND tx<>'' AND EXISTS
   (SELECT 1 FROM agent_traffic WHERE mode!='paused' AND issuer=? AND callback=?)`,
    )
    .get(hash, Date.now(), issuer, callback);
  if (!row) {
    db.exec("ROLLBACK");
    return null;
  }
  const data = JSON.parse(row.tx);
  if (
    data.issuer !== issuer ||
    data.callback !== callback ||
    !data.transaction
  ) {
    db.prepare("DELETE FROM flows WHERE hash=?").run(hash);
    db.exec("COMMIT");
    return null;
  }
  db.prepare("UPDATE flows SET tx='' WHERE hash=?").run(hash);
  db.exec("COMMIT");
  return data.transaction;
}

// Only called within the same transaction as creation of the website session.
export function finishFlow(db, hash, issuer) {
  return (
    db
      .prepare(
        `DELETE FROM flows WHERE hash=? AND tx='' AND expires>? AND EXISTS
   (SELECT 1 FROM agent_traffic WHERE mode!='paused' AND issuer=?)`,
      )
      .run(hash, Date.now(), issuer).changes === 1
  );
}
