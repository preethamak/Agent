import { test, after } from "node:test";
import assert from "node:assert/strict";
import {
  randomBytes,
  randomUUID,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import { resolve } from "node:path";
import { Registry, RegistryError } from "@agent/registry";
import { Operators } from "@agent/registry/operators";
import { SiteStore } from "@agent/registry/sites";
import { EnrollmentStore } from "@agent/registry/enrollment";
import { bindingBytes } from "@agent/identity/site-key";
import { developmentClient } from "../apps/issuer/fixture.mjs";
import { proofBytes } from "@agent/registry/proof";

const db = new Registry(resolve(".local/registry/socket"), "agent_test");
after(() => db.close());
const operators = new Operators(db),
  sites = new SiteStore(db),
  enrollment = new EnrollmentStore(db);
async function owner(t) {
  const session = randomBytes(32).toString("hex"),
    id = randomUUID();
  await operators.register(
    id,
    "Robin",
    null,
    { id: randomUUID(), publicKey: randomBytes(32), counter: 0 },
    session,
  );
  const workspace = (await operators.dashboard(session)).context.workspaceId;
  t.after(() =>
    db.transaction((sql) =>
      sql.query("DELETE FROM workspaces WHERE id=$1", [workspace]),
    ),
  );
  const agent = await operators.change(session, workspace, {
    action: "create",
    name: "Owl",
  });
  return {
    session,
    workspace,
    id,
    agent,
    overview: () => sites.overview(session, workspace),
    manage: (cmd) => sites.manage(session, workspace, cmd),
    pair: (cmd) => enrollment.manage(session, workspace, agent, cmd),
  };
}
const partner = (host) => ({
  action: "register",
  input: {
    name: "Partner",
    callback: "https://" + host + "/auth/agent/callback",
  },
});
function bind(site) {
  const keys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const key = keys.publicKey
    .export({ type: "spki", format: "der" })
    .toString("base64url");
  const sig = sign("sha256", bindingBytes(site.id, site.callback, key), {
    key: keys.privateKey,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  return {
    action: "provision",
    id: site.id,
    proof: "site-v1." + key + "." + sig,
  };
}

test("Visitor pairing requires both owners and never restores retired grants", async (t) => {
  const publisher = await owner(t),
    visitor = await owner(t),
    third = await owner(t);
  const host = "visit-" + randomUUID() + ".example.org";
  const [site] = await publisher.manage(partner(host));
  const id = site.id;
  const open = { action: "openVisitors", id, version: null };
  const discovery = () => sites.discover(host, visitor.workspace);
  assert.equal(await discovery(), null);
  await assert.rejects(publisher.manage(open), RegistryError);
  const dns = new SiteStore(db, async () => true);
  await dns.manage(publisher.session, publisher.workspace, {
    action: "verify",
    id,
  });
  await assert.rejects(publisher.manage(open), RegistryError);
  await publisher.manage(bind(site));
  assert.equal(await discovery(), null);
  await assert.rejects(visitor.manage(open), RegistryError);
  await publisher.manage(open);
  const listing = await discovery();
  assert.deepEqual(Object.keys(listing).sort(), [
    "id",
    "name",
    "sector",
    "version",
  ]);
  assert.equal(listing.id, id);
  assert.equal(await sites.discover(host, publisher.workspace), null);
  for (const wrong of [
    "https://" + host,
    "other." + host,
    host + "/path",
    host + ":443",
    host + "?x",
  ])
    assert.equal(await sites.discover(wrong), null);
  const visit = {
    action: "visit",
    label: "Visitor",
    id,
    version: listing.version,
  };
  await assert.rejects(publisher.pair(visit), RegistryError);
  await assert.rejects(visitor.pair(pair(id)), RegistryError);
  await assert.rejects(
    visitor.pair({ ...visit, version: randomUUID() }),
    RegistryError,
  );
  const row = (await visitor.pair(visit)).pending;
  assert.deepEqual(row.sites, [id]);
  assert.equal(await db.installation(row.installation, id), null);
  await approve(visitor, row);
  assert.equal(
    (await db.installation(row.installation, id)).agent,
    visitor.agent,
  );
  assert.equal(await db.installation(row.installation, "board"), null);
  assert.deepEqual(await visitor.overview(), { sites: [], runtimes: [] });
  const publicOverview = await publisher.overview();
  assert.deepEqual(publicOverview.runtimes, []);
  assert.deepEqual(publicOverview.sites.find((s) => s.id === id).visitorStats, {
    agents: 1,
    runtimes: 1,
  });
  assert.ok(!JSON.stringify(publicOverview).includes(visitor.agent));
  assert.ok(!JSON.stringify(publicOverview).includes(row.installation));
  const next = (await visitor.pair({ action: "rotate", id: row.installation }))
    .pending;
  await approve(visitor, next);
  assert.equal(await db.installation(row.installation, id), null);
  assert.ok(await db.installation(next.installation, id));
  const waiting = (await third.pair(visit)).pending;
  const close = { action: "closeVisitors", id, version: listing.version };
  await assert.rejects(visitor.manage(close), RegistryError);
  await publisher.manage(close);
  assert.equal(await discovery(), null);
  assert.equal(await db.installation(next.installation, id), null);
  await publisher.manage(open);
  const current = await discovery();
  assert.notEqual(current.version, listing.version);
  assert.deepEqual(
    (await publisher.overview()).sites.find((s) => s.id === id).visitorStats,
    { agents: 0, runtimes: 0 },
  );
  await assert.rejects(publisher.manage(close), RegistryError);
  await assert.rejects(approve(third, waiting), RegistryError);
  await assert.rejects(
    visitor.pair({ action: "rotate", id: next.installation }),
    RegistryError,
  );
  assert.equal(await db.installation(next.installation, id), null);
  const fresh = (await visitor.pair({ ...visit, version: current.version }))
    .pending;
  await approve(visitor, fresh);
  assert.ok(await db.installation(fresh.installation, id));
  await db.transaction((sql) =>
    sql.query(
      "UPDATE development_sites SET verified_until=now()-interval '1 second' WHERE id=$1",
      [id],
    ),
  );
  assert.equal(await discovery(), null);
  assert.equal(await db.installation(fresh.installation, id), null);
  await visitor.pair({ action: "revoke", id: fresh.installation });
});

test("Disabling a website while its DNS record is fetched cancels verification", async (t) => {
  const a = await owner(t);
  const [site] = await a.manage(
    partner("pending-" + randomUUID() + ".example.org"),
  );
  let disabled = false;
  const dns = new SiteStore(db, async () => {
    await a.manage({ action: "disable", id: site.id });
    disabled = true;
    return true;
  });
  await assert.rejects(
    dns.manage(a.session, a.workspace, { action: "verify", id: site.id }),
    /changed or expired/,
  );
  assert.equal(disabled, true);
  assert.equal(await sites.active(site.id), null);
});

test("An HTTPS site needs fresh exact DNS proof and a separate signing key", async (t) => {
  const a = await owner(t),
    b = await owner(t);
  const host = "app-" + randomUUID() + ".example.org";
  const [first] = await a.manage(partner(host));
  const [second] = await b.manage(partner(host));
  const id = first.id;
  assert.equal(first.domain.record, "_agent." + host);
  assert.notEqual(first.domain.value, second.domain.value);
  const cmd = bind(first);
  await assert.rejects(a.manage(cmd), /Verify/);
  assert.equal(await sites.active(id), null);
  await assert.rejects(a.pair(pair(id)), RegistryError);
  let calls = 0;
  const dns = new SiteStore(db, async (name, token) => {
    calls++;
    return name === first.domain.record && token === first.domain.value;
  });
  const verify = (who, site) =>
    dns.manage(who.session, who.workspace, { action: "verify", id: site.id });
  await assert.rejects(verify(b, first), RegistryError);
  assert.equal(calls, 0);
  await assert.rejects(verify(b, second), /matching TXT/);
  await assert.rejects(verify(b, second), /15 seconds/);
  assert.equal(calls, 1);
  const [verified] = await verify(a, first);
  assert.equal(verified.domain.verified, true);
  assert.equal(verified.domain.value, null);
  await assert.rejects(verify(a, first), RegistryError);
  assert.equal(await sites.active(id), null);
  await assert.rejects(a.pair(pair(id)), RegistryError);
  await a.manage(cmd);
  assert.ok((await sites.active(id)).domain.verified);
  assert.ok((await sites.provisionedClients()).some((c) => c.site.id === id));
  await a.pair(pair(id));
  await db.transaction((sql) =>
    sql.query(
      "UPDATE development_sites SET verified_until=now()-interval '1 second' WHERE id=$1",
      [id],
    ),
  );
  assert.equal(await sites.active(id), null);
  assert.ok(!(await sites.provisionedClients()).some((c) => c.site.id === id));
  const [renewal] = await a.manage({ action: "renew", id });
  assert.notEqual(renewal.domain.value, first.domain.value);
  await db.transaction((sql) =>
    sql.query(
      "UPDATE development_sites SET dns_checked_at=null WHERE id IN ($1,$2)",
      [id, second.id],
    ),
  );
  await assert.rejects(verify(a, first), /matching TXT/);
  const store = new SiteStore(db, async () => true);
  await assert.rejects(
    store.manage(b.session, b.workspace, { action: "verify", id: second.id }),
    /reserved/,
  );
});

const register = (host, port = 4456) => ({
  action: "register",
  input: {
    name: "Logbook",
    callback: "http://127.0.0." + host + ":" + port + "/auth/agent/callback",
  },
});
const pair = (id) => ({ action: "add", label: "Office", sites: [id] });

test("A workspace can reserve a host once, including concurrent registrations on different ports", async (t) => {
  const a = await owner(t),
    b = await owner(t);
  const results = await Promise.allSettled([
    a.manage(register(91)),
    b.manage(register(91, 4457)),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(
    results.find((r) => r.status === "rejected").reason instanceof
      RegistryError,
  );
  const [winner, other] = results[0].status === "fulfilled" ? [a, b] : [b, a];
  const [site] = await winner.manage({ action: "list" });
  assert.deepEqual(await other.manage({ action: "list" }), []);
  await assert.rejects(other.pair(pair(site.id)), RegistryError);
  await assert.rejects(
    other.manage({ action: "disable", id: site.id }),
    RegistryError,
  );
  await assert.rejects(
    sites.manage(other.session, winner.workspace, register(92)),
    RegistryError,
  );
  assert.deepEqual(await sites.active(site.id), site);
});

test("The owner must still have authority when a website change arrives", async (t) => {
  const a = await owner(t),
    b = await owner(t);
  await operators.manage(a.session, a.workspace, "add", b.id);
  await operators.manage(b.session, b.workspace, "switch", a.workspace);
  await assert.rejects(
    sites.manage(b.session, a.workspace, register(93)),
    RegistryError,
  );
  await operators.signOut(a.session);
  await assert.rejects(a.manage(register(93)), RegistryError);
});

async function approve(a, row) {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pem = publicKey.export({ type: "spki", format: "pem" });
  const { fingerprint } = await enrollment.prove(
    row.id,
    pem,
    sign(null, proofBytes(row, pem), privateKey).toString("base64url"),
  );
  await a.pair({ action: "approve", id: row.id, fingerprint });
}

test("Website overview follows approvals, suspension and revocation in the owner's workspace", async (t) => {
  const a = await owner(t),
    b = await owner(t);
  const [one] = await a.manage(register(82));
  const [two] = await a.manage(register(83));
  await b.manage(register(84));
  const row = (
    await a.pair({ ...pair(one.id), sites: [one.id, two.id, "board"] })
  ).pending;
  assert.deepEqual((await a.overview()).runtimes, []);
  await approve(a, row);
  const expected = [one, two].map(({ id }) => ({
    site: id,
    agent: a.agent,
    name: "Owl",
    label: "Office",
    enabled: true,
  }));
  assert.deepEqual(
    (await a.overview()).runtimes.sort((x, y) => x.site.localeCompare(y.site)),
    expected.sort((x, y) => x.site.localeCompare(y.site)),
  );
  assert.deepEqual((await b.overview()).runtimes, []);
  await assert.rejects(sites.overview(b.session, a.workspace), RegistryError);
  await operators.manage(a.session, a.workspace, "add", b.id);
  await operators.manage(b.session, b.workspace, "switch", a.workspace);
  await assert.rejects(sites.overview(b.session, a.workspace), RegistryError);

  const [agent] = (await operators.dashboard(a.session)).agents;
  await operators.change(a.session, a.workspace, {
    action: "suspend",
    id: agent.id,
    version: agent.version,
  });
  await a.manage({ action: "disable", id: one.id });
  assert.deepEqual((await a.overview()).runtimes, [
    {
      site: two.id,
      agent: a.agent,
      name: "Owl",
      label: "Office",
      enabled: false,
    },
  ]);
  await a.pair({ action: "revoke", id: row.installation });
  assert.deepEqual((await a.overview()).runtimes, []);
});

test("Disabling a site stops access and its pending rotation without revoking other sites", async (t) => {
  const a = await owner(t);
  const [site] = await a.manage(register(94));
  const row = (await a.pair({ ...pair(site.id), sites: [site.id, "board"] }))
    .pending;
  await approve(a, row);
  assert.ok(await db.installation(row.installation, site.id));
  const rotate = { action: "rotate", id: row.installation };
  const old = (await a.pair(rotate)).pending;
  await a.manage({ action: "disable", id: site.id });
  assert.equal(await sites.active(site.id), null);
  await assert.rejects(enrollment.describe(old.id), RegistryError);
  await assert.rejects(a.pair(pair(site.id)), RegistryError);
  await assert.rejects(a.manage(register(94)), RegistryError);
  assert.equal(await db.installation(row.installation, site.id), null);
  assert.ok(await db.installation(row.installation, "board"));
  assert.deepEqual((await a.pair(rotate)).pending.sites, ["board"]);
});

test("Only the owner can bind a website once, with a distinct key for its exact callback", async (t) => {
  const a = await owner(t),
    b = await owner(t);
  const [one] = await a.manage(register(85)),
    [two] = await b.manage(register(86));
  const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const key = pair.publicKey
    .export({ type: "spki", format: "der" })
    .toString("base64url");
  function proof(site) {
    const signature = sign(
      "sha256",
      bindingBytes(site.id, site.callback, key),
      { key: pair.privateKey, dsaEncoding: "ieee-p1363" },
    ).toString("base64url");
    return "site-v1." + key + "." + signature;
  }
  const cmd = { action: "provision", id: one.id, proof: proof(one) };
  await assert.rejects(b.manage(cmd), RegistryError);
  await assert.rejects(a.manage({ ...cmd, proof: proof(two) }), RegistryError);
  await assert.rejects(
    a.manage({ ...cmd, proof: proof({ ...one, callback: two.callback }) }),
    RegistryError,
  );
  await assert.rejects(a.manage({ ...cmd, proof: "invalid" }), RegistryError);
  assert.equal((await sites.active(one.id)).provisioned, false);
  const results = await Promise.allSettled([a.manage(cmd), a.manage(cmd)]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.ok(
    results.find((x) => x.status === "rejected").reason instanceof
      RegistryError,
  );
  const connected = (await sites.provisionedClients()).find(
    (c) => c.site.id === one.id,
  );
  assert.equal(connected.key.alg, "ES256");
  assert.equal("d" in connected.key, false);
  assert.equal(connected.site.provisioned, true);
  await assert.rejects(developmentClient(db, one.id), /unavailable/);
  await a.manage({ action: "disable", id: one.id });
  assert.ok(
    !(await sites.provisionedClients()).some((c) => c.site.id === one.id),
  );
  await assert.rejects(a.manage(cmd), RegistryError);
  await assert.rejects(
    b.manage({ ...cmd, id: two.id, proof: proof(two) }),
    /already registered/,
  );
});
