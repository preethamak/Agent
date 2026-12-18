import { test, afterEach } from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
import { settings } from "./doppler.mjs";
import { report, parseDsn } from "./sentry.mjs";
import { monitorWorker } from "./worker.mjs";

const key = "0123456789abcdef".repeat(2);
const dsn = "https://" + key + "@o1.ingest.us.sentry.io/123";
const service = "dp.st.stg.synthetic";
const originalFetch = globalThis.fetch;
const environment = { ...process.env };
const mock = () => Response.json({name:"SENTRY_DSN",value:{computed:dsn,raw:"excluded"}});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of ["MONITORING_DOPPLER_TOKEN","SENTRY_DSN","SENTRY_ENVIRONMENT","SENTRY_RELEASE"]) {
    if (environment[key] === undefined) delete process.env[key];
    else process.env[key] = environment[key];
  }
});

test("single-secret lookup isolates the Agent production project and bearer", async () => {
  let called = false;
  globalThis.fetch = async (url, options) => {
    assert.equal(url.href,"https://api.doppler.com/v3/configs/config/secret?project=agent&config=prd&name=SENTRY_DSN");
    assert.equal(options.headers.Authorization,"Bearer " + service);
    assert.equal(options.redirect,"error");
    called = true;
    return mock();
  };
  assert.deepEqual(await settings({DOPPLER_TOKEN:service},"production"),{SENTRY_DSN:dsn,SENTRY_ENVIRONMENT:"production"});
  assert.ok(called);
});

test("invalid configuration, permissions or redirection cannot inject a host", async () => {
  for (const value of ["", dsn+"?query", dsn.replace("https","http"),dsn.replace(".io/",".io.example/"),dsn.replace("@",":secret@")]) {
    assert.equal(parseDsn(value),undefined);
  }
  await assert.rejects(settings({DOPPLER_TOKEN:"personal"},"production"));
  await assert.rejects(settings({DOPPLER_TOKEN:service},"other"));
  for (const output of [new Response("excluded",{status:401}),Response.json({name:"SENTRY_DSN",value:{computed:"https://elsewhere.invalid"}})]) {
    globalThis.fetch = async () => output;
    await assert.rejects(settings({DOPPLER_TOKEN:service},"staging"),/^Error: Could not retrieve a valid Sentry DSN for agent\/stg$/);
  }
});

test("Cloudflare console drops request data and returns the exact response", async () => {
  const env = { SENTRY_DSN: dsn, SENTRY_ENVIRONMENT: "staging", SENTRY_RELEASE: "excluded" };
  const calls = [];
  const tasks = [];
  const ctx = { waitUntil(p) { tasks.push(p); } };
  globalThis.fetch = async (...args) => { calls.push(args); return new Response(); };
  const req = new Request("https://example.invalid/callback?code=excluded", {headers: {cookie: "excluded"}});
  for (const status of [200, 403, 421, 429, 501, 503]) {
    const res = new Response("excluded", {status});
    const worker = monitorWorker({fetch: async () => res}, "console");
    assert.equal(await worker.fetch(req,env,ctx), res);
  }
  await Promise.all(tasks);
  assert.equal(calls.length,1);
  const [url, options] = calls[0];
  assert.equal(url,"https://o1.ingest.us.sentry.io/api/123/envelope/");
  assert.equal(options.redirect,"manual");
  assert.doesNotMatch(JSON.stringify(calls), /excluded|callback|cookie/);
  const [head, item, event] = options.body.trim().split("\n").map(v=>JSON.parse(v));
  assert.equal(head.event_id,event.event_id);
  assert.equal(item.type,"event");
  assert.deepEqual(event.tags,{product:"agent",area:"console",code:"501"});
});

test("issuer Worker preserves thrown errors through delivery failures", async () => {
  const error = new Error("excluded");
  const worker = monitorWorker({fetch: async () => { throw error; }}, "issuer");
  const env = {SENTRY_DSN:dsn, SENTRY_ENVIRONMENT:"production"};
  let task;
  let body;
  globalThis.fetch = async (_url, init) => {body=init.body; throw new Error("unreachable");};
  await assert.rejects(worker.fetch({},env,{waitUntil(p){task=p;}}),e=>e===error);
  assert.equal(await task,false);
  assert.doesNotMatch(body,/excluded/);
  assert.match(body,/agent \/ issuer \/ failure/);
});

test("a real Node HTTP issuer emits only 5xx and keeps responses intact", async () => {
  process.env.SENTRY_ENVIRONMENT = "staging";
  process.env.MONITORING_DOPPLER_TOKEN = service;
  const events = [];
  let lookups = 0;
  globalThis.fetch = async (url, options) => {
    if (url instanceof URL && url.hostname === "api.doppler.com") {
      lookups++;
      return mock();
    }
    events.push({url,options});
    return new Response();
  };
  await import("./issuer.mjs");
  assert.equal(lookups,1);
  assert.equal(process.env.MONITORING_DOPPLER_TOKEN, undefined);
  const server = createServer((req,res) => {
    res.writeHead(Number(req.headers["x-result"]),{"set-cookie":"excluded"});
    res.end("excluded");
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  try {
    for (const status of [200,401,403,429,503,502]) {
      const response = await originalFetch("http://127.0.0.1:" + server.address().port + "/token?code=excluded",
        {headers:{"x-result":String(status),authorization:"Bearer excluded",cookie:"excluded"}});
      assert.equal(response.status,status);
      assert.equal(await response.text(),"excluded");
    }
    assert.equal(events.length,1);
    assert.match(events[0].options.body,/agent \/ issuer \/ 503/);
    assert.doesNotMatch(JSON.stringify(events), /excluded|dp\.st\.|\/token|authorization/i);
  } finally { server.close(); }
});

test("local monitoring can be disabled and delivery errors are bounded", async () => {
  let count=0;
  globalThis.fetch=async()=>{count++; throw new Error("unreachable");};
  assert.equal(await report({},"issuer",503),false);
  assert.equal(await report({SENTRY_DSN:dsn,SENTRY_ENVIRONMENT:"development"},"untrusted",503),false);
  assert.equal(count,0);
  assert.equal(await report({SENTRY_DSN:dsn,SENTRY_ENVIRONMENT:"development"},"issuer",503),false);
  assert.equal(count,1);
});
