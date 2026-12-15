import { bindings, defineConfig, defineWorker } from "cf/config";

const origin = process.env.AGENT_PILOT_ORIGIN;
const database = process.env.AGENT_PILOT_HYPERDRIVE;
if (origin !== undefined || database !== undefined) {
  if (
    !origin ||
    !database ||
    !/^[a-f0-9]{32}$/.test(database) ||
    /^0+$/.test(database)
  )
    throw new Error("Set both a pilot HTTPS origin and a Hyperdrive ID");
  const url = new URL(origin);
  if (
    url.protocol !== "https:" ||
    url.origin !== origin ||
    url.port ||
    !url.hostname.includes(".")
  )
    throw new Error("Use a canonical pilot HTTPS origin");
}
export default defineConfig({
  worker: defineWorker({
    name: "agent-pilot",
    entrypoint: "./worker/index.mjs",
    ...(origin
      ? {
          domains: [new URL(origin).hostname],
          placement: { mode: "smart" as const },
        }
      : {}),
    compatibilityDate: "2026-12-15",
    workersDev: false,
    previewUrls: false,
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      OPERATOR_ORIGIN: bindings.text(origin ?? "http://localhost:3210"),
      REGISTRY: bindings.hyperdrive({
        id: database ?? "00000000000000000000000000000000",
      }),
    },
  }),
});
