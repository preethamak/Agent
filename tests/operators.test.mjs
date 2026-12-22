import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { Registry, RegistryError } from "@agent/registry";
import { Operators } from "@agent/registry/operators";

const registry = new Registry(resolve(".local/registry/socket"), "agent_test");
const accounts = new Operators(registry);
const digest = () => randomBytes(32).toString("hex");
after(() => registry.close());

// Exercise persistence with synthetic public bytes. Playwright covers WebAuthn.
async function register(legacy = null) {
  const id = randomUUID(),
    session = digest();
  await accounts.register(
    id,
    "Casey",
    legacy,
    { id: randomUUID(), publicKey: randomBytes(32), counter: 0 },
    session,
  );
  const { context } = await accounts.dashboard(session);
  return { id, session, workspace: context.workspaceId };
}
test("Only one transaction consumes an unexpired browser challenge", async () => {
  const key = digest();
  const challenge = {
    challenge: digest(),
    new_operator: null,
    display_name: null,
    legacy_hash: null,
  };
  await accounts.begin(key, challenge);
  const results = await Promise.all([
    accounts.consume(key),
    accounts.consume(key),
  ]);
  assert.deepEqual(results.filter(Boolean), [challenge]);
  await accounts.begin(key, challenge);
  await registry.transaction((db) =>
    db.query(
      "UPDATE operator_challenges SET expires_at=now() WHERE digest=$1",
      [key],
    ),
  );
  assert.equal(await accounts.consume(key), null);
});
test("Concurrent development transfer preserves the agent and gives ownership once", async () => {
  const legacy = digest();
  const agent = await registry.change(legacy, {
    action: "create",
    name: "Orchid",
  });
  const results = await Promise.allSettled([
    register(legacy),
    register(legacy),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(
    results.find((r) => r.status === "rejected").reason instanceof
      RegistryError,
  );
  const owner = results.find((r) => r.status === "fulfilled").value;
  assert.equal((await accounts.dashboard(owner.session)).agents[0].id, agent);
  assert.equal(await accounts.legacyCount(legacy), 0);
});
test("Only the owner can manage membership and changes follow the active workspace", async () => {
  const a = await register(),
    b = await register(),
    c = await register();
  await assert.rejects(
    accounts.manage(b.session, b.workspace, "switch", a.workspace),
    RegistryError,
  );
  await accounts.manage(a.session, a.workspace, "add", b.id);
  await accounts.manage(b.session, b.workspace, "switch", a.workspace);
  await assert.rejects(
    accounts.manage(b.session, a.workspace, "add", c.id),
    RegistryError,
  );
  await assert.rejects(
    accounts.manage(b.session, a.workspace, "remove", a.id),
    RegistryError,
  );
  await assert.rejects(
    accounts.change(b.session, b.workspace, {
      action: "create",
      name: "Stale",
    }),
    RegistryError,
  );
  const agent = await accounts.change(b.session, a.workspace, {
    action: "create",
    name: "Scout",
  });
  const event = await registry.transaction((db) =>
    db.query(
      "SELECT operator_id FROM agent_events WHERE agent_id=$1 AND action='created'",
      [agent],
    ),
  );
  assert.equal(event.rows[0].operator_id, b.id);
  await accounts.manage(a.session, a.workspace, "remove", b.id);
  assert.equal(await accounts.dashboard(b.session), null);
  await assert.rejects(
    accounts.change(b.session, a.workspace, {
      action: "create",
      name: "Stale",
    }),
    RegistryError,
  );
  assert.equal((await accounts.dashboard(a.session)).agents.length, 1);
});
test("Sign-out and server expiry both terminate access", async () => {
  const a = await register(),
    b = await register();
  await accounts.signOut(a.session);
  await registry.transaction((db) =>
    db.query("UPDATE operator_sessions SET expires_at=now() WHERE digest=$1", [
      b.session,
    ]),
  );
  for (const account of [a, b]) {
    assert.equal(await accounts.dashboard(account.session), null);
    await assert.rejects(
      accounts.change(account.session, account.workspace, {
        action: "create",
        name: "Late",
      }),
      RegistryError,
    );
  }
});

test("Ending other sessions is scoped to the current operator and preserves this browser", async () => {
  const owner = await register(),
    other = await register(),
    second = digest();
  await registry.transaction((db) =>
    db.query(
      "INSERT INTO operator_sessions(digest,operator_id,workspace_id) VALUES($1,$2,$3)",
      [second, owner.id, owner.workspace],
    ),
  );
  assert.equal((await accounts.security(owner.session)).others, 1);
  await assert.rejects(
    accounts.endOtherSessions(owner.session, other.id),
    RegistryError,
  );
  assert.ok(await accounts.security(second));
  await accounts.endOtherSessions(owner.session, owner.id);
  assert.equal(await accounts.security(second), null);
  assert.equal((await accounts.security(owner.session)).others, 0);
  assert.ok(await accounts.security(other.session));
  await assert.rejects(
    accounts.endOtherSessions(second, owner.id),
    RegistryError,
  );
});

test("External identities require a single-use enrollment and never match by name or across providers", async () => {
  const ticket = digest(),
    subject = randomUUID(),
    first = digest(),
    id = randomUUID();
  assert.equal(
    await accounts.external("google", subject, first, ticket),
    "enroll",
  );
  assert.equal(await accounts.dashboard(first), null);
  assert.equal(await accounts.pendingProvider(ticket), "google");
  const key = () => ({
    id: randomUUID(),
    publicKey: randomBytes(32),
    counter: 0,
  });
  await accounts.register(id, "Casey", null, key(), first, ticket);
  assert.equal(await accounts.pendingProvider(ticket), undefined);
  await assert.rejects(
    accounts.register(randomUUID(), "Casey", null, key(), digest(), ticket),
    RegistryError,
  );
  const returning = digest();
  assert.equal(
    await accounts.external("google", subject, returning, digest()),
    "signed_in",
  );
  assert.equal((await accounts.dashboard(returning)).context.actor.id, id);
  const other = digest();
  assert.equal(
    await accounts.external("github", subject, other, digest()),
    "enroll",
  );
  assert.equal(await accounts.dashboard(other), null);
});

test("One Google invitation is bound to a subject and consumed only on a successful registration", async () => {
  const subject = randomUUID();
  const enroll = async (provider = "google", sub = subject) => {
    const ticket = digest();
    assert.equal(
      await accounts.external(provider, sub, digest(), ticket),
      "enroll",
    );
    return ticket;
  };
  const one = await enroll(),
    two = await enroll(),
    other = await enroll("google", randomUUID()),
    gh = await enroll("github");
  const { reference, invited } = await accounts.googleInvitation(one);
  assert.equal(invited, false);
  assert.match(reference, /^[a-f0-9]{32}$/);
  assert.equal((await accounts.googleInvitation(two)).reference, reference);
  assert.equal(await accounts.googleInvitation(gh), undefined);
  const sql = (query) =>
    registry.transaction((db) => db.query(query, [reference]));
  await sql(
    "INSERT INTO operator_google_invitations VALUES($1,clock_timestamp()-interval '1 minute')",
  );
  const submit = (ticket, session = digest()) =>
    accounts.register(
      randomUUID(),
      "Pilot",
      null,
      { id: randomUUID(), publicKey: randomBytes(32), counter: 0 },
      session,
      ticket,
      true,
    );
  await assert.rejects(submit(one), RegistryError);
  await sql(
    "UPDATE operator_google_invitations SET expires_at=clock_timestamp()+interval '1 hour' WHERE reference=$1",
  );
  assert.equal((await accounts.googleInvitation(two)).invited, true);
  assert.equal((await accounts.googleInvitation(other)).invited, false);
  for (const t of [gh, other, undefined])
    await assert.rejects(submit(t), RegistryError);
  const existing = await register();
  await assert.rejects(submit(one, existing.session));
  assert.equal((await accounts.googleInvitation(one)).invited, true);
  const results = await Promise.allSettled([submit(one), submit(two)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    (await sql("SELECT 1 FROM operator_google_invitations WHERE reference=$1"))
      .rowCount,
    0,
  );
  const session = digest();
  assert.equal(
    await accounts.external("google", subject, session, digest()),
    "signed_in",
  );
  assert.ok(await accounts.dashboard(session));
});

test("Selective console sign-out affects only the selected active session of this operator", async () => {
  const owner = await register(),
    other = await register();
  const [first, second, expired] = [digest(), digest(), digest()];
  await registry.transaction((db) =>
    db.query(
      "INSERT INTO operator_sessions(digest,operator_id,workspace_id,expires_at) VALUES ($1,$4,$5,now()+interval '1 hour'), ($2,$4,$5,now()+interval '2 hours'), ($3,$4,$5,now()-interval '1 hour')",
      [first, second, expired, owner.id, owner.workspace],
    ),
  );
  const list = await accounts.security(owner.session);
  assert.equal(list.others, 2);
  const reference = (await accounts.security(first)).reference;
  assert.ok(list.sessions.some((s) => s.reference === reference));
  assert.ok(!JSON.stringify(list).includes(first));
  for (const ref of [
    "",
    list.reference,
    (await accounts.security(other.session)).reference,
  ])
    await assert.rejects(
      accounts.endSession(owner.session, owner.id, ref),
      RegistryError,
    );
  await assert.rejects(
    accounts.endSession(owner.session, other.id, reference),
    RegistryError,
  );
  await accounts.endSession(owner.session, owner.id, reference);
  assert.equal(await accounts.security(first), null);
  await assert.rejects(
    accounts.endSession(owner.session, owner.id, reference),
    RegistryError,
  );
  assert.equal((await accounts.security(owner.session)).others, 1);
  assert.ok(await accounts.security(second));
  assert.ok(await accounts.security(other.session));
});
