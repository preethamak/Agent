import { env } from "cloudflare:workers";
import { cache } from "react";
import { Pool } from "pg";
import { Registry } from "@agent/registry";

// The Worker has its own route and origin configuration.
export const disposablePilot = false;
export const inviteRequired = false;
export const allowConsole = () => true;
export const workerOrigin = env.OPERATOR_ORIGIN;
if (!workerOrigin) throw new Error("Worker requires OPERATOR_ORIGIN");

export const pilotIssuer = env.PILOT_ISSUER || undefined;
export const pilotCommand = env.PILOT_ISSUER
  ? "export AGENT_PILOT_ORIGIN=" +
    workerOrigin +
    " AGENT_PILOT_ISSUER=" +
    env.PILOT_ISSUER
  : undefined;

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
