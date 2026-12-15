import { resolve, join } from "node:path";
import { protocolStore } from "../apps/issuer/protocol-store.mjs";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { loadSchedule } from "../apps/issuer/local-schedule.mjs";
import { Registry } from "@agent/registry";
import { SiteStore } from "@agent/registry/sites";
import { issuerHandler, issuer } from "../apps/issuer/fixture.mjs";
import {
  testing,
  home,
  localFile,
} from "../packages/identity/development-files.mjs";
import { listenLocal } from "./listen-local.mjs";

export async function startIssuer(now = Date.now) {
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
    const directory = join(home, "issuer");
    const encoded = await localFile(directory, "state.key", () =>
      randomBytes(32).toString("base64url"),
    );
    const secret = Buffer.from(encoded, "base64url");
    if (secret.toString("base64url") !== encoded) throw new Error();
    const storage = protocolStore(db, secret);
    await storage.prune();
    let handler,
      pending,
      due = 0;
    async function update() {
      const schedule = await db.transaction(async (client) => {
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
    const server = createServer((req, res) => handler(req, res));
    let cleanup;
    await listenLocal(server, issuer, async () => {
      clearInterval(cleanup);
      await pending?.catch(() => {});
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
