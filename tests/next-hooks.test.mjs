import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHmac, randomBytes } from "node:crypto";
import {
  prepareOutbox,
  enqueue,
  manage,
  deliver,
} from "../scripts/next/outbox.mjs";

function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  prepareOutbox(db);
  const now = Date.now();
  const env = {
    AGENT_WEBHOOK_URL: "https://receiver.example/events",
    AGENT_WEBHOOK_SECRET: randomBytes(32).toString("hex"),
  };
  const store = (op) => {
    try {
      return op(db);
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
    }
  };
  return { db, store, env, now };
}

test("Delivery is opt-in, transactional and bound to one endpoint. A retry keeps its event ID and refreshes its signature", async (t) => {
  const { db, store, env, now } = setup(t);
  enqueue(db, "alice", "sign-in", now);
  assert.equal(manage(db, "status", env).queued, 0);
  manage(db, "enable", env);
  db.exec("BEGIN");
  enqueue(db, "alice", "layout-changed", now);
  db.exec("ROLLBACK");
  assert.equal(manage(db, "status", env).queued, 0);
  enqueue(db, "alice", "approve", now);
  const other = { ...env, AGENT_WEBHOOK_URL: "https://another.example/events" };
  assert.throws(() => store((db) => manage(db, "enable", other)));
  let time = now;
  let calls = 0;
  let event;
  const send = async (url, options) => {
    calls++;
    assert.equal(url, env.AGENT_WEBHOOK_URL);
    assert.equal(options.redirect, "error");
    const { headers, body } = options;
    const stamp = String(Math.floor(time / 1000));
    assert.equal(headers["agent-timestamp"], stamp);
    assert.equal(
      headers["agent-signature"],
      "v1=" +
        createHmac("sha256", Buffer.from(env.AGENT_WEBHOOK_SECRET, "hex"))
          .update(stamp + "." + body)
          .digest("hex"),
    );
    const data = JSON.parse(body);
    assert.ok(data.id);
    assert.deepEqual(data, {
      account: "alice",
      type: "approve",
      id: data.id,
      at: new Date(now).toISOString(),
    });
    if (event) assert.deepEqual(data, event);
    event = data;
    return new Response(null, { status: calls === 1 ? 503 : 204 });
  };
  const drain = () => deliver(store, env, send, () => time);
  await assert.rejects(deliver(store, other, send));
  assert.equal((await drain()).postponed, 1);
  assert.equal((await drain()).delivered, 0);
  assert.equal(calls, 1);
  time += 60000;
  assert.equal((await drain()).delivered, 1);
  assert.equal(calls, 2);
  assert.equal(manage(db, "status", env).queued, 0);
});
test("Separate workers do not send the same in-flight event. Delivery can pause, fail and recover", async (t) => {
  const { db, store, env, now } = setup(t);
  manage(db, "enable", env);
  enqueue(db, "alice", "sign-out", now);
  let count = 0;
  const send = async () => {
    count++;
    throw Error("offline");
  };
  let time = now;
  const drain = () => deliver(store, env, send, () => time);
  await Promise.all([drain(), drain()]);
  assert.equal(count, 1);
  for (let i = 0; i < 5; i++) {
    time += 43200000;
    await drain();
  }
  assert.equal(manage(db, "status", env, time).failed, 1);
  manage(db, "pause", env, time);
  enqueue(db, "bob", "sign-in", time);
  await assert.rejects(drain());
  assert.equal(manage(db, "retry", env, time).queued, 1);
  manage(db, "enable", env, time);
  assert.equal(
    (
      await deliver(
        store,
        env,
        async () => new Response(null, { status: 204 }),
        () => time,
      )
    ).delivered,
    1,
  );
});
test("The queue has a size cap and a seven-day retention period", (t) => {
  const { db, store, env, now } = setup(t);
  for (const url of [
    "http://receiver.example",
    "https://a.example/h?key=1",
    "https://a.example/h#f",
  ]) {
    assert.throws(() =>
      store((db) => manage(db, "enable", { ...env, AGENT_WEBHOOK_URL: url })),
    );
  }
  manage(db, "enable", env);
  for (let n = 0; n < 1001; n++) enqueue(db, "bob", "requested", now);
  assert.deepEqual(
    { ...manage(db, "status", env, now) },
    { queued: 1000, failed: 0, dropped: 1, enabled: 1 },
  );
  assert.deepEqual(
    { ...manage(db, "status", env, now + 7 * 86400000) },
    { queued: 0, failed: 0, dropped: 1001, enabled: 1 },
  );
});

test("An owner enables delivery, the website signs in and the CLI drains an event to a local TLS receiver", async (t) => {
  const { mkdtempSync, mkdirSync, readFileSync, rmSync } =
    await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const { createServer } = await import("node:https");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { randomUUID } = await import("node:crypto");
  const exec = promisify(execFile);
  const cwd = mkdtempSync(join(tmpdir(), "agent-hooks-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const cert = join(cwd, "cert.pem"),
    key = join(cwd, "key.pem");
  await exec("openssl", [
    "req",
    "-x509",
    "-newkey",
    "ec",
    "-pkeyopt",
    "ec_paramgen_curve:P-256",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=IP:127.0.0.1",
    "-keyout",
    key,
    "-out",
    cert,
  ]);
  const entries = [];
  const server = createServer(
    { cert: readFileSync(cert), key: readFileSync(key) },
    async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      entries.push({ headers: req.headers, body });
      res.writeHead(204).end();
    },
  );
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  t.after(() => server.close());
  const id = randomUUID();
  mkdirSync(join(cwd, ".local/websites", id), { recursive: true, mode: 0o700 });
  const secret = randomBytes(32);
  const env = {
    AGENT_CLIENT_ID: id,
    AGENT_WEBHOOK_SECRET: secret.toString("hex"),
    AGENT_WEBHOOK_URL: "https://127.0.0.1:" + server.address().port + "/events",
    NODE_EXTRA_CA_CERTS: cert,
  };
  const hooks = async (op) =>
    JSON.parse(
      (
        await exec(process.execPath, [resolve("scripts/next/hooks.mjs"), op], {
          env,
          cwd,
        })
      ).stdout,
    );
  assert.equal((await hooks("status")).enabled, 0);
  await hooks("enable");
  const path = pathToFileURL(resolve("scripts/next/store.mjs")).href;
  await exec(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import {enter,withAccountStore} from ${JSON.stringify(path)};
      withAccountStore(db=>{
        db.prepare("UPDATE agent_traffic SET issuer=?,callback=?").run("fixture","fixture-callback");
        db.prepare("INSERT INTO flows VALUES(?,?,?)").run("claimed","",Date.now()+60000);
      });
      enter({issuer:"fixture",subject:"test-agent"},"disposable","claimed")`,
    ],
    { cwd, env: { AGENT_CLIENT_ID: id } },
  );
  assert.equal((await hooks("status")).queued, 1);
  assert.equal(entries.length, 0);
  assert.equal((await hooks("drain")).delivered, 1);
  assert.equal((await hooks("status")).queued, 0);
  assert.equal(entries.length, 1);
  const { headers, body } = entries[0];
  assert.equal(
    headers["agent-signature"],
    "v1=" +
      createHmac("sha256", secret)
        .update(headers["agent-timestamp"] + "." + body)
        .digest("hex"),
  );
  assert.equal(JSON.parse(body).type, "requested");
  assert.doesNotMatch(body, /fixture|test-agent|disposable/);
});
