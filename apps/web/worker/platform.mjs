import { env } from "cloudflare:workers";
import { cache } from "react";
import { Pool } from "pg";
import { Registry } from "@agent/registry";

export const workerOrigin = env.OPERATOR_ORIGIN;
if (!workerOrigin) throw new Error("Worker requires OPERATOR_ORIGIN");

// Hyperdrive owns the upstream pool. Never reuse a connection between requests.
export const db = new Registry(
  cache(() => {
    const connectionString = env.REGISTRY?.connectionString;
    if (!connectionString)
      throw new Error("Worker requires the registry binding");
    return new Pool({
      connectionString,
      max: 2,
      connectionTimeoutMillis: 4000,
      idleTimeoutMillis: 0,
    });
  }),
);
