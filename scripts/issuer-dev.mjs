import { resolve, join } from "node:path";
import { protocolStore } from "../apps/issuer/protocol-store.mjs";
import {
  createPrivateKey,
  generateKeyPairSync,
  randomBytes,
} from "node:crypto";
import { Registry } from "@agent/registry";
import { SiteStore } from "@agent/registry/sites";
import { createTestIssuer, issuer } from "../apps/issuer/fixture.mjs";
import {
  testing,
  home,
  localFile,
} from "../packages/identity/development-files.mjs";
import { listenLocal } from "./listen-local.mjs";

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
  const pem = await localFile(join(home, "issuer"), "development.pem", () =>
    generateKeyPairSync("rsa", { modulusLength: 3072 }).privateKey.export({
      type: "pkcs8",
      format: "pem",
    }),
  );
  const key = createPrivateKey(pem);
  if (
    key.asymmetricKeyType !== "rsa" ||
    key.asymmetricKeyDetails.modulusLength < 3072
  )
    throw new Error();
  const encoded = await localFile(join(home, "issuer"), "state.key", () =>
    randomBytes(32).toString("base64url"),
  );
  const secret = Buffer.from(encoded, "base64url");
  if (secret.toString("base64url") !== encoded) throw new Error();
  const storage = protocolStore(db, secret);
  await storage.prune();
  const server = createTestIssuer(clients, db, key, storage);
  let cleanup;
  await listenLocal(server, issuer, async () => {
    clearInterval(cleanup);
    await db.close();
  });
  cleanup = setInterval(() => {
    storage
      .prune()
      .catch(() => console.error("Unable to prune expired issuer records."));
  }, 60000);
  cleanup.unref();
  console.log("Registered websites:", clients.length);
} catch {
  await db.close();
  console.error(
    "Connect at least one website first. Check the registry, issuer key permissions and port 4310.",
  );
  process.send?.({ ready: false });
  process.exitCode = 1;
}
