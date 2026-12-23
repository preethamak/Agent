import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

test("The website upgrade preserves membership and bounds history separately for each account", async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "site-upgrade-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const id = randomUUID();
  const directory = join(cwd, ".local/websites", id);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const filename = join(directory, "accounts.sqlite");
  const db = new DatabaseSync(filename);
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY, issuer TEXT, subject TEXT,approved INTEGER,compact INTEGER);
    CREATE TABLE sessions(hash TEXT PRIMARY KEY,account TEXT,expires INTEGER);
    INSERT INTO sessions VALUES('previous','member',9999999999999);
    INSERT INTO accounts VALUES('member','issuer','one',1,1),('pending','issuer','two',0,0);`);
  db.close();
  const { chmod } = await import("node:fs/promises");
  await chmod(filename, 0o600);
  const source = pathToFileURL(resolve("scripts/next/store.mjs")).href;
  const script = `import {record,withAccountStore} from ${JSON.stringify(source)};
    withAccountStore(db=>{
      if(db.prepare("SELECT count(*) AS total FROM sessions").get().total!==0) throw Error("Upgrade retained an unbound session");
      record(db,'pending','requested');
      for(let i=0;i<105;i++) record(db,'member','sign-in');
      console.log(JSON.stringify(db.prepare("SELECT id,can_edit,compact,(SELECT count(*) FROM activity WHERE account=a.id) AS count FROM accounts a ORDER BY id").all()));
    });`;
  const result = execFileSync(
    process.execPath,
    ["--input-type=module", "-e", script],
    { cwd, env: { AGENT_CLIENT_ID: id }, encoding: "utf8" },
  );
  assert.deepEqual(JSON.parse(result), [
    { id: "member", can_edit: 1, compact: 1, count: 100 },
    { id: "pending", can_edit: 0, compact: 0, count: 1 },
  ]);
});
