import test, { after } from "node:test";
import assert from "node:assert/strict";
import {
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
} from "node:crypto";
import { resolve } from "node:path";
import { Registry, RegistryError } from "@agent/registry";
import { Operators } from "@agent/registry/operators";
import { EnrollmentStore } from "@agent/registry/enrollment";
import { proofBytes } from "@agent/registry/proof";

const db = new Registry(resolve(".local/registry/socket"), "agent_test");
const operators = new Operators(db);
const store = new EnrollmentStore(db);
after(() => db.close());

async function owner() {
  const session = randomBytes(32).toString("hex"),
    id = randomUUID();
  await operators.register(
    id,
    "Morgan",
    null,
    { id: randomUUID(), publicKey: randomBytes(32), counter: 0 },
    session,
  );
  const workspace = (await operators.dashboard(session)).context.workspaceId;
  const agent = await operators.change(session, workspace, {
    action: "create",
    name: "Sparrow",
  });
  return {
    session,
    workspace,
    agent,
    id,
    manage: (cmd) => store.manage(session, workspace, agent, cmd),
  };
}
const add = { action: "add", label: "Laptop", sites: ["board"] };
function keyProof(row) {
  const keys = generateKeyPairSync("ed25519");
  const pem = keys.publicKey.export({ type: "spki", format: "pem" });
  return {
    pem,
    signature: sign(null, proofBytes(row, pem), keys.privateKey).toString(
      "base64url",
    ),
  };
}
async function prove(row) {
  const { pem, signature } = keyProof(row);
  const { fingerprint } = await store.prove(row.id, pem, signature);
  return { action: "approve", id: row.id, fingerprint };
}
test("Only an owner can request pairing and editors cannot approve it", async () => {
  const a = await owner(),
    b = await owner();
  await assert.rejects(
    store.manage(b.session, a.workspace, a.agent, add),
    RegistryError,
  );
  await a.manage({ action: "list" });
  await operators.manage(a.session, a.workspace, "add", b.id);
  await operators.manage(b.session, b.workspace, "switch", a.workspace);
  const pending = (await a.manage(add)).pending;
  const cmd = await prove(pending);
  await assert.rejects(
    store.manage(b.session, a.workspace, a.agent, cmd),
    RegistryError,
  );
  await operators.manage(a.session, a.workspace, "remove", b.id);
  await assert.rejects(a.manage(cmd), RegistryError);
  assert.equal((await a.manage({ action: "list" })).active.length, 0);
});
test("Proof binds the sites, one fresh public key and exact owner approval", async () => {
  const a = await owner();
  await assert.rejects(a.manage({ ...add, sites: ["other"] }), RegistryError);
  const row = (await a.manage(add)).pending;
  const mismatch = keyProof({ ...row, sites: ["notes"] });
  await assert.rejects(
    store.prove(row.id, mismatch.pem, mismatch.signature),
    RegistryError,
  );
  const { pem, signature } = keyProof(row);
  const { fingerprint } = await store.prove(row.id, pem, signature);
  await assert.rejects(store.prove(row.id, pem, signature), RegistryError);
  assert.equal(await db.installation(row.installation, "board"), null);
  await assert.rejects(
    a.manage({ action: "approve", id: row.id, fingerprint: "different" }),
    RegistryError,
  );
  const cmd = { action: "approve", id: row.id, fingerprint };
  const results = await Promise.allSettled([a.manage(cmd), a.manage(cmd)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    (await db.installation(row.installation, "board")).agent,
    a.agent,
  );
  assert.equal(await db.installation(row.installation, "notes"), null);
});
test("Expired, cancelled and suspended requests cannot finish after resume", async () => {
  const a = await owner();
  const first = (await a.manage(add)).pending;
  const approved = await prove(first);
  await db.transaction((sql) =>
    sql.query("UPDATE enrollment_requests SET expires_at=now() WHERE id=$1", [
      first.id,
    ]),
  );
  await assert.rejects(a.manage(approved), RegistryError);
  const second = (await a.manage(add)).pending;
  await a.manage({ action: "cancel", id: second.id });
  await assert.rejects(store.describe(second.id), RegistryError);
  const third = await prove((await a.manage(add)).pending);
  await operators.change(a.session, a.workspace, {
    action: "suspend",
    id: a.agent,
    version: 1,
  });
  await operators.change(a.session, a.workspace, {
    action: "resume",
    id: a.agent,
    version: 2,
  });
  await assert.rejects(a.manage(third), RegistryError);
  assert.equal((await a.manage({ action: "list" })).active.length, 0);
});
test("Revoking a key also cancels its pending replacement", async () => {
  const a = await owner();
  const first = (await a.manage(add)).pending;
  await a.manage(await prove(first));
  const second = (await a.manage({ action: "rotate", id: first.installation }))
    .pending;
  const rotation = await prove(second);
  assert.equal(
    (await db.installation(first.installation, "board")).agent,
    a.agent,
  );
  await a.manage({ action: "revoke", id: first.installation });
  await assert.rejects(a.manage(rotation), RegistryError);
  assert.equal(await db.installation(first.installation, "board"), null);
  assert.equal(await db.installation(second.installation, "board"), null);
});

test("Access overview follows pairing, owner scope, suspension and revocation", async () => {
  const a = await owner(),
    b = await owner();
  const read = async () => (await operators.access(a.session)).rows;
  const row = (await a.manage({ ...add, sites: ["board", "notes"] })).pending;
  assert.deepEqual(
    (await read()).map((r) => r.pending),
    [true, true],
  );
  assert.deepEqual((await operators.access(b.session)).rows, []);
  await operators.manage(a.session, a.workspace, "add", b.id);
  await operators.manage(b.session, b.workspace, "switch", a.workspace);
  assert.equal(await operators.access(b.session), null);
  await a.manage(await prove(row));
  const rows = await read();
  assert.deepEqual(
    rows.map((r) => [r.host, r.available]),
    [
      ["Board", true],
      ["Notes", true],
    ],
  );
  assert.ok(rows.every((r) => !("public_key" in r)));
  await operators.change(a.session, a.workspace, {
    action: "suspend",
    id: a.agent,
    version: 1,
  });
  assert.ok((await read()).every((r) => !r.available));
  await a.manage({ action: "revoke", id: row.installation });
  assert.deepEqual(await read(), []);
});

test("Owners can narrow a runtime without restoring old grants during rotation", async () => {
  const a = await owner(),
    b = await owner();
  const row = (await a.manage({ ...add, sites: ["board", "notes"] })).pending;
  await a.manage(await prove(row));
  const id = row.installation;
  const rotate = await prove(
    (await a.manage({ action: "rotate", id })).pending,
  );
  const remove = { action: "removeSite", id, site: "board" };
  await assert.rejects(b.manage(remove), RegistryError);
  await assert.rejects(a.manage({ ...remove, site: "other" }), RegistryError);
  assert.equal(
    (await operators.access(a.session)).rows.find(
      (r) => r.id === id && r.site === "board",
    ).removable,
    true,
  );
  const changes = await Promise.allSettled([
    a.manage(remove),
    a.manage(remove),
  ]);
  assert.equal(changes.filter((r) => r.status === "fulfilled").length, 1);
  await assert.rejects(a.manage(rotate), RegistryError);
  await assert.rejects(a.manage({ ...remove, site: "notes" }), RegistryError);
  assert.equal(await db.installation(id, "board"), null);
  assert.equal((await db.installation(id, "notes")).agent, a.agent);
  const rows = (await operators.access(a.session)).rows;
  assert.deepEqual(
    rows.map((r) => [r.site, r.removable]),
    [["notes", false]],
  );
  const events = await db.transaction(
    async (client) =>
      (
        await client.query(
          "SELECT removed_site FROM installation_events WHERE installation_id=$1 AND action='site_removed'",
          [id],
        )
      ).rows,
  );
  assert.deepEqual(events, [{ removed_site: "board" }]);
});
