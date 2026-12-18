import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import {
  developmentIssuer,
  configuredPilot,
  marginCallback,
} from "@agent/identity/development";
import {
  websiteConfig,
  home,
} from "../packages/identity/development-files.mjs";
import { listenLocal } from "./listen-local.mjs";

// The site process reads its own configuration and never opens the registry.
try {
  const {
    id,
    callback,
    privateKey: key,
  } = await websiteConfig(process.argv[2]);
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    key.export({ type: "pkcs8", format: "der" }),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const issuer = configuredPilot()?.issuer ?? developmentIssuer;
  const margin = callback === marginCallback;
  const directory = join(home, margin ? "margin" : "journals");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const filename = join(directory, id + ".sqlite");
  const server = margin
    ? (await import("../apps/margin/server.mjs")).marginServer({
        filename,
        client: { issuer, id, privateKey },
      })
    : await (
        await import("../examples/journal.mjs")
      ).createJournal({
        filename,
        issuer,
        client: { client_id: id, redirect_uris: [callback], privateKey },
      });
  await listenLocal(server, new URL(callback).origin);
} catch {
  console.error(
    "Check your local website configuration, provider and website port.",
  );
  process.send?.({ ready: false });
  process.exitCode = 1;
}
