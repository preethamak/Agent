import { createServer } from "node:http";
import { createPrivateKey, createPublicKey } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { Pool } from "pg";
import { Registry } from "@agent/registry";
import { SiteStore } from "@agent/registry/sites";
import { issuerHandler } from "./fixture.mjs";
import { clientMetadata } from "./clients.mjs";
import { protocolStore } from "./protocol-store.mjs";
import { signingKeys, overlapMs } from "./signing.mjs";

const scope = new AsyncLocalStorage();
const registry = new Registry(() => {
  const pool = scope.getStore();
  if (!pool) throw new Error("Registry outside request");
  return pool;
});

function scoped(run) {
  const pool = new Pool({
    connectionString: env.REGISTRY.connectionString,
    max: 2,
    connectionTimeoutMillis: 4000,
    idleTimeoutMillis: 0,
  });
  return scope.run(pool, run);
}

function schedule(source) {
  const versions = JSON.parse(source);
  if (!Array.isArray(versions) || versions.length < 2 || versions.length > 6)
    throw new Error("Missing signing plan");
  return versions.map(({ at, pem }, i) => {
    if (
      !Number.isSafeInteger(at) ||
      at < 0 ||
      (i > 0 && at - versions[i - 1].at <= overlapMs)
    )
      throw new Error("Invalid activation time");
    return { at, key: createPrivateKey(pem) };
  });
}

let state;
function issuerState() {
  if (state) return state;
  const secret = Buffer.from(env.STORAGE_KEY, "base64url");
  if (secret.toString("base64url") !== env.STORAGE_KEY)
    throw new Error("Invalid storage key");
  state = {
    storage: protocolStore(registry, secret),
    versions: schedule(env.SIGNING_SCHEDULE),
  };
  return state;
}

// Keep only the public client configuration and handler across requests.
// Each request still checks registration, installation and grant state in PG.
let current;
async function provider() {
  const { storage, versions } = issuerState();
  const now = Date.now();
  const index = versions.findLastIndex((v) => v.at <= now);
  if (index < 0 || (current && index < current.index))
    throw new Error("No current issuer key");
  const overlap = index > 0 && now < versions[index].at + overlapMs;
  const clients = (await new SiteStore(registry).provisionedClients()).map(
    clientMetadata,
  );
  const snapshot = JSON.stringify(clients);
  if (
    current?.index === index &&
    current.overlap === overlap &&
    current.snapshot === snapshot
  )
    return current.handler;
  const keys = signingKeys(
    versions[index].key,
    versions[index + 1]?.key,
    overlap ? createPublicKey(versions[index - 1].key) : undefined,
  );
  const handler = issuerHandler(clients, registry, keys, storage, env.ISSUER);
  current = { index, overlap, snapshot, handler };
  return handler;
}
const server = createServer((req, res) =>
  scoped(async () => {
    try {
      const handle = await provider();
      await handle(req, res);
    } catch {
      if (!res.headersSent) res.writeHead(503, { "Cache-Control": "no-store" });
      res.end("Issuer unavailable");
    }
  }),
);
const adapter = httpServerHandler(server);
export default {
  fetch(request, bindings, ctx) {
    if (new URL(request.url).origin !== bindings.ISSUER)
      return new Response("Unexpected host", { status: 421 });
    return adapter.fetch(request, bindings, ctx);
  },
  async scheduled() {
    await scoped(() => issuerState().storage.prune());
  },
};
