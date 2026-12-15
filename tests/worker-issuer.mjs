import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { join, resolve } from "node:path";
import {
  testing,
  home,
  localFile,
} from "../packages/identity/development-files.mjs";
import {
  configuredPilot,
  developmentIssuer,
} from "@agent/identity/development";
import { tlsOptions } from "./worker-tls.mjs";
const issuer = configuredPilot()?.issuer ?? developmentIssuer;
import { overlapMs, rotationMs } from "../apps/issuer/signing.mjs";

if (!testing || !process.send || !process.env.AGENT_TEST_SOCKET)
  throw new Error("An isolated worker rehearsal is required");
const dir = join(home, "worker-keys");
const storage = await localFile(dir, "state", () =>
  randomBytes(32).toString("base64url"),
);
const keys = await Promise.all(
  [0, 1, 2].map((i) =>
    localFile(dir, "test-" + i + ".pem", () =>
      generateKeyPairSync("rsa", { modulusLength: 3072 }).privateKey.export({
        type: "pkcs8",
        format: "pem",
      }),
    ),
  ),
);
function options(stage) {
  const now = Date.now();
  const second =
    stage === "retired"
      ? now - overlapMs - 1000
      : stage === "rotate"
        ? now - 1000
        : now + rotationMs;
  return convertV4MiniflareOptions({
    host: "127.0.0.1",
    port: 4310,
    ...tlsOptions(),
    inspectorPort: 0,
    workers: [
      {
        name: "issuer",
        modules: true,
        scriptPath: resolve(
          "apps/issuer/.cloudflare/output/v1/workers/default/bundle/index.js",
        ),
        compatibilityDate: "2026-12-15",
        compatibilityFlags: ["nodejs_compat"],
        hyperdrives: {
          REGISTRY:
            process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_REGISTRY,
        },
        bindings: {
          ISSUER: issuer,
          STORAGE_KEY: storage,
          SIGNING_SCHEDULE: JSON.stringify(
            keys.map((pem, index) => ({
              pem,
              at: second + (index - 1) * rotationMs,
            })),
          ),
        },
      },
    ],
  });
}
const mf = new Miniflare(options(process.argv[2]));
await mf.ready;
let closing;
function close() {
  closing ??= mf.dispose().finally(() => {
    if (process.connected) process.disconnect();
  });
}
process.once("SIGINT", close);
process.once("SIGTERM", close);
process.once("disconnect", close);
process.on("message", async (step) => {
  if (!["rotate", "retire"].includes(step)) throw new Error("Unexpected step");
  await mf.setOptions(options(step === "retire" ? "retired" : step));
  await mf.ready;
  process.send({ completed: step });
});
process.send({ ready: true, origin: issuer });
