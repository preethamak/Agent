import { traffic } from "./traffic.mjs";
import { estimate, report, policy, changeLimits } from "./usage.mjs";
import { clientId, record, reviewCode, withAccountStore } from "./store.mjs";
const [op, id, ...extra] = process.argv.slice(2);
try {
  withAccountStore((db) => {
    if (op === "traffic" && !extra.length) {
      console.log(JSON.stringify(traffic(db, id)));
      return;
    }
    if (op === "list" && id === undefined) {
      for (const row of db
        .prepare("SELECT id,approved,can_edit FROM accounts ORDER BY rowid")
        .all())
        console.log(
          row.id,
          !row.approved ? "pending" : row.can_edit ? "active" : "viewer",
        );
      for (const row of db
        .prepare("SELECT account,hash FROM invitations WHERE expires>?")
        .all(Date.now()))
        console.log(row.account, "review", reviewCode(row.hash));
      return;
    }
    if (op === "usage" && id === undefined) {
      console.log(
        JSON.stringify(
          db
            .prepare(
              `SELECT
        count(*) FILTER (WHERE approved=1 AND can_edit=1) AS editors,
        count(*) FILTER (WHERE approved=1 AND can_edit=0) AS viewers,
        (SELECT count(DISTINCT account) FROM invitations WHERE expires>?) AS waiting,
        (SELECT count(*) FROM sessions WHERE expires>?) AS sessions
        FROM accounts`,
            )
            .get(Date.now(), Date.now()),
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
    if (!["approve", "viewer", "revoke", "end-sessions"].includes(op))
      throw Error();
    db.exec("BEGIN IMMEDIATE");
    if (op !== "end-sessions") {
      const result = db
        .prepare("UPDATE accounts SET approved=?,can_edit=? WHERE id=?")
        .run(Number(op !== "revoke"), Number(op === "approve"), id);
      if (!result.changes) throw Error();
      db.prepare("DELETE FROM invitations WHERE account=?").run(id);
    }
    if (op === "revoke" || op === "end-sessions")
      db.prepare("DELETE FROM sessions WHERE account=?").run(id);
    record(db, id, op);
    db.exec("COMMIT");
    console.log(
      {
        approve: "Membership approved. Sign in again.",
        viewer: "Read-only membership granted.",
        revoke: "Membership removed. Sessions ended.",
        "end-sessions": "Sessions ended. Membership unchanged.",
      }[op],
    );
  });
} catch {
  console.error(
    "Check AGENT_CLIENT_ID and private storage. Use traffic [status|drain|pause|resume], list, usage, report [YYYY-MM], estimate YYYY-MM CURRENCY MINOR_PER_WRITE, limits <account> [PER_MINUTE PER_MONTH|off], history <account>, approve <account>, viewer <account>, end-sessions <account> or revoke <account> from the website root.",
  );
  process.exitCode = 1;
}
