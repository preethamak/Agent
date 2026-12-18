import { createServer as httpsServer } from "node:https";
import { createServer as httpServer } from "node:http";
import { issuerRequests } from "./issuer-requests.mjs";
import { once } from "node:events";
import { Pool } from "pg";
import { Registry } from "@agent/registry";
import { hostedIssuer } from "./hosted.mjs";

// The listener and the Vercel function share the privilege checks and OIDC service.
export async function createIssuerService({
  issuer,
  settings,
  database,
  ingress,
  maxConnections = 4,
}) {
  const pool = new Pool({
    ...database,
    ssl: { rejectUnauthorized: true },
    max: maxConnections,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: 10000,
  });
  pool.on("error", () => console.error("Issuer database connection lost"));
  let requests, closed;
  async function stop() {
    await requests?.drain();
    await pool.end();
  }
  const close = () => (closed ??= stop());
  try {
    // Test the effective login before handling requests, including privileges
    // inherited through group roles and individual column grants.
    const access = await pool.query(`
      SELECT 1 FROM (VALUES
        ('public.operators'), ('public.operator_challenges'),
        ('public.operator_passkeys'), ('public.operator_key_changes'),
        ('public.operator_sessions')
      ) AS protected(name)
      WHERE has_any_column_privilege(current_user, name, 'SELECT,INSERT,UPDATE,REFERENCES')
         OR has_table_privilege(current_user, name, 'DELETE,TRUNCATE,TRIGGER')
      LIMIT 1
    `);
    if (access.rowCount) throw new Error("Issuer has operator privileges");
    const registry = new Registry(() => pool);
    const service = hostedIssuer(registry, {
      ISSUER: issuer,
      STORAGE_KEY: settings.STORAGE_KEY,
      SIGNING_SCHEDULE: settings.SIGNING_SCHEDULE,
    });
    await service.ready();
    await service.prune();
    requests = issuerRequests(service, issuer, ingress);

    return { handle: requests.handle, close };
  } catch (error) {
    await close();
    throw error;
  }
}

// The private listener remains the default. Only an explicitly configured
// managed service receives HTTP from its TLS-terminating load balancer.
export async function startIssuer({
  issuer,
  settings,
  database,
  tls,
  ingress,
}) {
  if (!!tls === !!ingress) throw new Error("Choose one issuer transport");
  const requests = await createIssuerService({
    issuer,
    settings,
    database,
    ingress,
  });
  let server, closed;
  async function stop() {
    if (server?.listening) {
      const drained = once(server, "close");
      server.close();
      const force = setTimeout(() => server.closeAllConnections(), 10000);
      try {
        await drained;
      } finally {
        clearTimeout(force);
      }
    }

    await requests.close();
  }
  const close = () => (closed ??= stop());
  try {
    const limits = { headersTimeout: 10000, requestTimeout: 30000 };
    server = ingress
      ? httpServer(limits, requests.handle)
      : httpsServer(
          { ...limits, key: tls.key, cert: tls.cert, minVersion: "TLSv1.2" },
          requests.handle,
        );
    server.listen(ingress?.port ?? 4310, ingress?.bind ?? "127.0.0.1");
    await once(server, "listening");
    return { close, port: server.address().port };
  } catch (error) {
    await close();
    throw error;
  }
}
