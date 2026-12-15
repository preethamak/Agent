import { createServer } from "node:https";
import { once } from "node:events";
import { Pool } from "pg";
import { Registry } from "@agent/registry";
import { hostedIssuer } from "./hosted.mjs";

// Terminate TLS on loopback, behind a private ingress which preserves Host.
// The public issuer is deployment configuration, independent of that listener.
export async function startIssuer({ issuer, settings, database, tls }) {
  const pool = new Pool({
    ...database,
    ssl: { rejectUnauthorized: true },
    max: 4,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: 10000,
  });
  pool.on("error", () => console.error("Issuer database connection lost"));
  let server, timer, pruning, closed;
  async function stop() {
    clearInterval(timer);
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
    await pruning;
    await pool.end();
  }
  const close = () => (closed ??= stop());
  try {
    const registry = new Registry(() => pool);
    const service = hostedIssuer(registry, {
      ISSUER: issuer,
      STORAGE_KEY: settings.STORAGE_KEY,
      SIGNING_SCHEDULE: settings.SIGNING_SCHEDULE,
    });
    await service.ready();
    await service.prune();
    server = createServer(
      {
        key: tls.key,
        cert: tls.cert,
        minVersion: "TLSv1.2",
        headersTimeout: 10000,
        requestTimeout: 30000,
      },
      service.handle,
    );
    server.listen(4310, "127.0.0.1");
    await once(server, "listening");
    timer = setInterval(() => {
      if (pruning) return;
      pruning = service
        .prune()
        .catch(() => console.error("Issuer cleanup failed"))
        .finally(() => {
          pruning = undefined;
        });
    }, 300000);
    timer.unref();
    return { close };
  } catch (error) {
    await close();
    throw error;
  }
}
