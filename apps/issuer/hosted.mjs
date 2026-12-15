import { createPrivateKey, createPublicKey } from "node:crypto";
import { SiteStore } from "@agent/registry/sites";
import { issuerHandler } from "./fixture.mjs";
import { clientMetadata } from "./clients.mjs";
import { protocolStore } from "./protocol-store.mjs";
import { signingKeys, overlapMs } from "./signing.mjs";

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

// Each runtime supplies a registry and a single immutable deployment configuration.
export function hostedIssuer(
  registry,
  { ISSUER, STORAGE_KEY, SIGNING_SCHEDULE },
) {
  const secret = Buffer.from(STORAGE_KEY, "base64url");
  if (secret.toString("base64url") !== STORAGE_KEY)
    throw new Error("Invalid storage key");
  const host = new URL(ISSUER).host;
  const state = {
    storage: protocolStore(registry, secret),
    versions: schedule(SIGNING_SCHEDULE),
  };

  // Keep only the public client configuration and handler across requests.
  // Each request still checks registration, installation and grant state in PG.
  let current;
  async function provider() {
    const { storage, versions } = state;
    const clients = (await new SiteStore(registry).provisionedClients()).map(
      clientMetadata,
    );
    // Choose the signing key after the asynchronous registry read.
    const now = Date.now();
    const index = versions.findLastIndex((v) => v.at <= now);
    if (index < 0 || (current && index < current.index))
      throw new Error("No current issuer key");
    const overlap = index > 0 && now < versions[index].at + overlapMs;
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
    const handler = issuerHandler(clients, registry, keys, storage, ISSUER);
    current = { index, overlap, snapshot, handler };
    return handler;
  }
  return {
    prune: () => state.storage.prune(),
    async ready() {
      await provider();
    },
    async handle(req, res) {
      if (req.headers.host !== host) {
        res.writeHead(421, { "Cache-Control": "no-store" });
        return res.end("Unexpected host");
      }
      try {
        const handle = await provider();
        await handle(req, res);
      } catch {
        if (!res.headersSent)
          res.writeHead(503, { "Cache-Control": "no-store" });
        res.end("Issuer unavailable");
      }
    },
  };
}
