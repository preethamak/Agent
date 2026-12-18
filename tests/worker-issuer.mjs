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
function settings(stage) {
  const now = Date.now();
  const second =
    stage === "retired"
      ? now - overlapMs - 1000
      : stage === "rotate"
        ? now - 1000
        : now + rotationMs;
  return {
    ISSUER: issuer,
    STORAGE_KEY: storage,
    SIGNING_SCHEDULE: JSON.stringify(
      keys.map((pem, index) => ({
        pem,
        at: second + (index - 1) * rotationMs,
      })),
    ),
  };
}
function options(stage) {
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
        bindings: settings(stage),
      },
    ],
  });
}
async function launch(stage) {
  if (process.env.AGENT_TEST_NODE_ISSUER === "1") {
    const { startIssuer } = await import("../apps/issuer/node-server.mjs");
    const { readFile } = await import("node:fs/promises");
    const { httpsKey: key, httpsCert: cert } = tlsOptions();
    if (!key || !cert) throw new Error("Requires HTTPS");
    const password = (
      await readFile(join(process.env.AGENT_TEST_SOCKET, "issuer-pw"), "utf8")
    ).trim();
    const launchNode =
      process.env.AGENT_TEST_VERCEL === "1"
        ? (await import("./vercel-ingress.mjs")).startVercel
        : process.env.AGENT_TEST_RENDER === "1"
          ? (await import("./render-ingress.mjs")).startBehindProxy
          : startIssuer;
    return launchNode({
      issuer,
      settings: settings(stage),
      tls: { key, cert },
      database: {
        host: "127.0.0.1",
        port: 55437,
        database: "agent_test",
        user: "pilot_issuer",
        password,
      },
    });
  }
  const mf = new Miniflare(options(stage));
  await mf.ready;
  return {
    close: () => mf.dispose(),
    async update(stage) {
      await mf.setOptions(options(stage));
      await mf.ready;
    },
  };
}
let running = await launch(process.argv[2]);
let closing;
function close() {
  closing ??= running.close().finally(() => {
    if (process.connected) process.disconnect();
  });
}
process.once("SIGINT", close);
process.once("SIGTERM", close);
process.once("disconnect", close);
process.on("message", async (step) => {
  if (!["rotate", "retire"].includes(step)) throw new Error("Unexpected step");
  const stage = step === "retire" ? "retired" : step;
  if (running.update) await running.update(stage);
  else {
    await running.close();
    running = await launch(stage);
  }
  process.send({ completed: step });
});
process.send({ ready: true, origin: issuer });
