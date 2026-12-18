import { reviewCode, withAccountStore } from "./store.mjs";
const [op, id, ...extra] = process.argv.slice(2);
try {
  withAccountStore((db) => {
    if (op === "list" && !id) {
      for (const row of db
        .prepare("SELECT id,approved FROM accounts ORDER BY rowid")
        .all())
        console.log(row.id, row.approved ? "active" : "pending");
      for (const row of db
        .prepare("SELECT account,hash FROM invitations WHERE expires>?")
        .all(Date.now()))
        console.log(row.account, "review", reviewCode(row.hash));
      return;
    }
    if (!["approve", "revoke"].includes(op) || !id || extra.length)
      throw Error();
    db.exec("BEGIN IMMEDIATE");
    if (
      !db
        .prepare("UPDATE accounts SET approved=? WHERE id=?")
        .run(Number(op === "approve"), id).changes
    )
      throw Error();
    db.prepare("DELETE FROM invitations WHERE account=?").run(id);
    if (op === "revoke")
      db.prepare("DELETE FROM sessions WHERE account=?").run(id);
    db.exec("COMMIT");
    console.log(
      op === "approve"
        ? "Membership approved. Sign in again."
        : "Membership removed. Sessions ended.",
    );
  });
} catch {
  console.error(
    "Check AGENT_CLIENT_ID and private storage. Use list, approve <account> or revoke <account> from the website root.",
  );
  process.exitCode = 1;
}
