import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { join, resolve } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { tlsOptions } from "./worker-tls.mjs";

if (process.env.AGENT_TEST_HTTPS !== "1" || !process.env.AGENT_TEST_SOCKET)
  throw new Error("Requires an isolated rehearsal");
const root = resolve("apps/web/.cloudflare/output/v1/workers/default");
const bundle = join(root, "bundle");
// Follow the actual build. Vite emits .js or .mjs based on the web package type.
const { mainModule } = JSON.parse(
  readFileSync(join(root, "worker.config.json"), "utf8"),
).manifest;
const files = readdirSync(bundle, { recursive: true }).filter((f) =>
  /\.m?js$/.test(f),
);
if (!files.includes(mainModule))
  throw new Error("Missing console Worker entry in the local bundle");
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: "127.0.0.1",
    port: 3210,
    inspectorPort: 0,
    ...tlsOptions(),
    // Only the isolated rehearsal handles this reserved hostname. No
    // public DNS or partner site is contacted by the integration test.
    outboundService: async (request) => {
      const url = new URL(request.url);
      const record = "_agent.partner.example.org";
      if (
        url.origin !== "https://cloudflare-dns.com" ||
        url.pathname !== "/dns-query" ||
        url.searchParams.get("name") !== record ||
        url.searchParams.get("type") !== "TXT"
      )
        return new Response("Unconfigured test target", { status: 404 });
      const value = readFileSync(
        join(process.env.AGENT_TEST_SOCKET, "partner.txt"),
        "utf8",
      );
      return Response.json({
        Status: 0,
        TC: false,
        Answer: [{ name: record + ".", type: 16, data: JSON.stringify(value) }],
      });
    },
    modulesRoot: bundle,
    modules: [mainModule, ...files.filter((f) => f !== mainModule)].map(
      (path) => ({
        type: "ESModule",
        path: join(bundle, path),
      }),
    ),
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
