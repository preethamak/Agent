import { traffic } from "./traffic.mjs";
import { estimate, report, policy, changeLimits } from "./usage.mjs";
import {
  digest,
  clientId,
  decide,
  record,
  reviewCode,
  withAccountStore,
} from "./store.mjs";
const [op, id, ...extra] = process.argv.slice(2);
try {
  if (op === "cutover") {
    const [issuer, callback] = extra;
    if (
      extra.length !== 2 ||
      !issuer ||
      !callback ||
      !["drain", "pause", "check-paused", "resume", "status"].includes(id)
    )
      throw Error("Invalid cutover arguments");
    const state = withAccountStore(
      (db) =>
        traffic(db, id === "check-paused" ? "status" : id, {
          issuer,
          callback,
        }),
      { existingOnly: true },
    );
    if (state.blocked) {
      console.log(JSON.stringify(state));
      process.exitCode = 2;
    } else {
      const { mode, attempts, sessions, invitations } = state;
      const pausedAndClear =
        mode === "paused" && !attempts && !sessions && !invitations;
      console.log(
        JSON.stringify({
          mode,
          attempts,
          sessions,
          invitations,
          pausedAndClear,
        }),
      );
      if (id === "check-paused" && !pausedAndClear) process.exitCode = 2;
    }
  } else manageMembers();
} catch {
  usage();
}
function manageMembers() {
  withAccountStore((db) => {
    if (op === "traffic" && id === "check-paused" && !extra.length) {
      const state = traffic(db);
      const ready =
        state.mode === "paused" &&
        Boolean(state.issuer && state.callback) &&
        !state.sessions &&
        !state.attempts &&
        !state.invitations;
      console.log(JSON.stringify({ pausedAndClear: ready, mode: state.mode }));
      if (!ready) process.exitCode = 2;
      return;
    }
    if (op === "traffic" && !extra.length) {
      console.log(JSON.stringify(traffic(db, id)));
      return;
    }
    if (op === "list" && id === undefined) {
      for (const row of db
        .prepare(
          "SELECT id,approved,can_edit, r.account AS requester FROM accounts a LEFT JOIN review_members r ON r.account=a.id ORDER BY a.rowid",
        )
        .all())
        console.log(
          row.id,
          !row.approved
            ? "pending"
            : row.can_edit
              ? "active"
              : row.requester
                ? "requester"
                : "viewer",
        );
      for (const row of db
        .prepare("SELECT account,hash FROM invitations WHERE expires>?")
        .all(Date.now()))
        console.log(row.account, "review", reviewCode(row.hash));
      return;
    }
    if (op === "requests" && id === undefined) {
      const requests = db
        .prepare(
          `SELECT id, account, CASE compact WHEN 1 THEN 'compact' ELSE 'comfortable' END AS layout,
        strftime('%Y-%m-%dT%H:%M:%fZ',expires/1000.0,'unixepoch') AS expires
        FROM change_requests WHERE expires>? ORDER BY expires,id`,
        )
        .all(Date.now());
      console.log(JSON.stringify(requests));
      return;
    }
    if (op === "usage" && id === undefined) {
      console.log(
        JSON.stringify(
          db
            .prepare(
              `SELECT
        count(*) FILTER (WHERE approved=1 AND can_edit=1) AS editors,
        count(*) FILTER (WHERE approved=1 AND can_edit=0 AND id NOT IN (SELECT account FROM review_members)) AS viewers,
        (SELECT count(*) FROM review_members) AS requesters,
        (SELECT count(*) FROM change_requests WHERE expires>?) AS requests,
        (SELECT count(DISTINCT account) FROM invitations WHERE expires>?) AS waiting,
        (SELECT count(*) FROM sessions WHERE expires>?) AS sessions
        FROM accounts`,
            )
            .get(Date.now(), Date.now(), Date.now()),
        ),
      );
      return;
    }
    if (op === "report" && !extra.length) {
      console.log(JSON.stringify(report(db, clientId, id)));
      return;
    }
    if (op === "estimate" && extra.length === 2) {
      console.log(JSON.stringify(estimate(report(db, clientId, id), ...extra)));
      return;
    }
    if (!id || !db.prepare("SELECT 1 FROM accounts WHERE id=?").get(id))
      throw Error();
    if (op === "sessions" || op === "end-session") {
      const ending = op === "end-session";
      if (extra.length !== Number(ending)) throw Error();
      db.exec(ending ? "BEGIN IMMEDIATE" : "BEGIN");
      const rows = db
        .prepare(
          "SELECT hash,expires FROM sessions WHERE account=? AND expires>? ORDER BY expires,hash",
        )
        .all(id, Date.now());
      const reference = (row) =>
        digest("session-review:" + row.hash).slice(0, 24);
      if (!ending) {
        db.exec("COMMIT");
        console.log(
          JSON.stringify(
            rows.map((row) => ({
              reference: reference(row),
              expires: new Date(row.expires).toISOString(),
            })),
          ),
        );
        return;
      }
      const matches = rows.filter((row) => reference(row) === extra[0]);
      if (matches.length !== 1) {
        db.exec("ROLLBACK");
        console.log(JSON.stringify({ ended: false }));
        process.exitCode = 2;
        return;
      }
      db.prepare("DELETE FROM sessions WHERE account=? AND hash=?").run(
        id,
        matches[0].hash,
      );
      record(db, id, op);
      db.exec("COMMIT");
      console.log(JSON.stringify({ ended: true }));
      return;
    }
    if (["accept", "deny"].includes(op) && extra.length === 1) {
      const outcome = decide(db, id, extra[0], op);
      console.log(JSON.stringify(outcome));
      if (outcome.status === "unavailable" || outcome.status === "limited")
        process.exitCode = 2;
      return;
    }
    if (op === "limits" && [0, 2].includes(extra.length)) {
      if (extra.length) {
        db.exec("BEGIN IMMEDIATE");
        changeLimits(db, id, ...extra);
        record(db, id, "limits-changed");
        db.exec("COMMIT");
      }
      console.log(JSON.stringify(policy(db, id)));
      return;
    }
    if (extra.length) throw Error();
    if (op === "history") {
      for (const row of db
        .prepare(
          "SELECT at,action FROM activity WHERE account=? ORDER BY id DESC LIMIT 100",
        )
        .all(id))
        console.log(new Date(row.at).toISOString(), row.action);
      return;
    }
    if (
      !["approve", "viewer", "requester", "revoke", "end-sessions"].includes(op)
    )
      throw Error();
    db.exec("BEGIN IMMEDIATE");
    if (op !== "end-sessions") {
      const result = db
        .prepare("UPDATE accounts SET approved=?,can_edit=? WHERE id=?")
        .run(Number(op !== "revoke"), Number(op === "approve"), id);
      if (!result.changes) throw Error();
      if (op === "requester")
        db.prepare(
          "INSERT OR IGNORE INTO review_members(account) VALUES(?)",
        ).run(id);
      else db.prepare("DELETE FROM review_members WHERE account=?").run(id);
      db.prepare("DELETE FROM invitations WHERE account=?").run(id);
    }
    if (op === "revoke" || op === "end-sessions")
      db.prepare("DELETE FROM sessions WHERE account=?").run(id);
    record(db, id, op);
    db.exec("COMMIT");
    console.log(
      {
        approve: "Membership approved. Sign in again.",
        requester: "Changes require owner approval.",
        viewer: "Read-only membership granted.",
        revoke: "Membership removed. Sessions ended.",
        "end-sessions": "Sessions ended. Membership unchanged.",
      }[op],
    );
  });
}
function usage() {
  console.error(
    "Check AGENT_CLIENT_ID and private storage. Use cutover <status|drain|pause|check-paused|resume> <issuer> <callback>, traffic [check-paused|status|drain|pause|resume], list, usage, report [YYYY-MM], estimate YYYY-MM CURRENCY MINOR_PER_WRITE, limits <account> [PER_MINUTE PER_MONTH|off], history <account>, approve <account>, viewer <account>, requester <account>, requests, accept <account> <request>, deny <account> <request>, sessions <account>, end-session <account> <reference>, end-sessions <account> or revoke <account> from the website root.",
  );
  process.exitCode = 1;
}
