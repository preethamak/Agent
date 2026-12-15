import { resolve, join } from "node:path";
import { protocolStore } from "../apps/issuer/protocol-store.mjs";
import { createServer } from "node:http";
import {
  issuerStorageKey,
  loadSchedule,
} from "../apps/issuer/local-schedule.mjs";
import { Registry } from "@agent/registry";
import { SiteStore } from "@agent/registry/sites";
import { issuerHandler, issuer } from "../apps/issuer/fixture.mjs";
import { testing, home } from "../packages/identity/development-files.mjs";
import { listenLocal } from "./listen-local.mjs";

export async function startIssuer(now = Date.now, managed = null) {
  if (managed !== null && typeof managed.snapshot !== "function")
    throw new Error("Missing managed signing schedule");
  const db = new Registry(
    resolve(".local/registry/socket"),
    testing ? "agent_test" : "agent_dev",
  );
  try {
    const active = await new SiteStore(db).provisionedClients();
    if (!active.length) throw new Error();
    const clients = active.map(({ site, key }) => ({
      client_id: site.id,
      redirect_uris: [site.callback],
      subject_type: "pairwise",
      token_endpoint_auth_method: "private_key_jwt",
      token_endpoint_auth_signing_alg: "ES256",
      jwks: { keys: [key] },
    }));
    const directory = join(home, managed ? "issuer-kms" : "issuer");
    const secret = await issuerStorageKey(directory);
    const storage = protocolStore(db, secret);
    await storage.prune();
    let handler,
      pending,
      due = 0;
    async function update() {
      const schedule = managed
        ? managed.snapshot()
        : await db.transaction(async (client) => {
            // Serialize startup and maintenance for the local issuer in this registry.
            await client.query("SELECT pg_advisory_xact_lock(4310, 1)");
            return loadSchedule(directory, secret, now());
          });
      // Swap only after the replacement is ready. Requests already in progress
      // retain their original handler, cookies and protocol storage.
      const replacement = issuerHandler(clients, db, schedule.keys, storage);
      handler = replacement;
      due = schedule.due;
    }
    function refresh() {
      if (now() < due) return;
      pending ??= update().finally(() => {
        pending = undefined;
      });
      return pending;
    }
    await refresh();
    const server = createServer(async (req, res) => {
      // A request may arrive between the scheduled activation and the
      // next maintenance tick. Never issue under a superseded KMS key.
      if (managed && now() >= due) {
        try {
          await refresh();
        } catch {
          res.writeHead(503, { "Cache-Control": "no-store" });
          res.end("Sign-in unavailable");
          return;
        }
      }
      return handler(req, res);
    });
    let cleanup;
    await listenLocal(server, issuer, async () => {
      clearInterval(cleanup);
      await pending?.catch(() => {});
      managed?.close();
      await db.close();
    });
    cleanup = setInterval(() => {
      refresh()?.catch(() =>
        console.error("Issuer key rotation failed. Retrying in one minute."),
      );
      storage
        .prune()
        .catch(() => console.error("Unable to prune expired issuer records."));
    }, 60000);
    cleanup.unref();
    console.log("Registered websites:", clients.length);
    return refresh;
  } catch (error) {
    await db.close();
    throw error;
  }
}

if (import.meta.main) {
  try {
    await startIssuer();
  } catch {
    console.error(
      "Connect at least one website first. Check the registry, issuer key permissions and port 4310.",
    );
    process.send?.({ ready: false });
    process.exitCode = 1;
  }
}
