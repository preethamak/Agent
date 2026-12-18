import { monitorWorker } from "../../ops/monitoring/worker.mjs";
import { createServer } from "node:http";
import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { Pool } from "pg";
import { Registry } from "@agent/registry";
import { hostedIssuer } from "./hosted.mjs";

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

let current;
function issuer() {
  return (current ??= hostedIssuer(registry, env));
}
const server = createServer((req, res) =>
  scoped(() => issuer().handle(req, res)),
);
const adapter = httpServerHandler(server);
const issuerWorker = {
  fetch(request, bindings, ctx) {
    if (new URL(request.url).origin !== bindings.ISSUER)
      return new Response("Unexpected host", { status: 421 });
    return adapter.fetch(request, bindings, ctx);
  },
  async scheduled() {
    await scoped(() => issuer().prune());
  },
};
export default monitorWorker(issuerWorker, "issuer");
