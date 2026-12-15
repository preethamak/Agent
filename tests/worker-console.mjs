import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { join, resolve } from "node:path";
import { readdirSync } from "node:fs";
import { tlsOptions } from "./worker-tls.mjs";

if (process.env.AGENT_TEST_HTTPS !== "1" || !process.env.AGENT_TEST_SOCKET)
  throw new Error("Requires an isolated rehearsal");
const root = resolve("apps/web/.cloudflare/output/v1/workers/default");
const bundle = join(root, "bundle");
const files = readdirSync(bundle, { recursive: true }).filter(
  (f) => /\.m?js$/.test(f) && f !== "index.mjs",
);
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: "127.0.0.1",
    port: 3210,
    inspectorPort: 0,
    ...tlsOptions(),
    modulesRoot: bundle,
    modules: ["index.mjs", ...files].map((path) => ({
      type: "ESModule",
      path: join(bundle, path),
    })),
    compatibilityDate: "2026-12-15",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      directory: join(root, "assets"),
      binding: "ASSETS",
      routerConfig: {
        has_user_worker: true,
        invoke_user_worker_ahead_of_assets: false,
      },
    },
    bindings: {
      OPERATOR_ORIGIN: "https://localhost:3210",
      PILOT_ISSUER: "https://127.0.0.1:4310",
    },
    hyperdrives: {
      REGISTRY:
        process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_REGISTRY,
    },
  }),
);
await mf.ready;
process.once("SIGTERM", () => mf.dispose());
process.once("SIGINT", () => mf.dispose());
