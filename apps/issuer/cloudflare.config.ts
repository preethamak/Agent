import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

const origin = process.env.AGENT_PILOT_ISSUER;
const database = process.env.AGENT_PILOT_HYPERDRIVE;
if (origin !== undefined || database !== undefined) {
  if (
    !origin ||
    !database ||
    !/^[a-f0-9]{32}$/.test(database) ||
    /^0+$/.test(database)
  )
    throw new Error("Set both issuer HTTPS origin and Hyperdrive ID");
  const url = new URL(origin);
  if (
    url.protocol !== "https:" ||
    url.origin !== origin ||
    url.port ||
    !url.hostname.includes(".") ||
    origin === process.env.AGENT_PILOT_ORIGIN
  )
    throw new Error("Use a separate canonical issuer origin");
}
export default defineConfig({
  worker: defineWorker({
    name: "agent-pilot-issuer",
    entrypoint: "./worker.mjs",
    compatibilityDate: "2026-12-15",
    workersDev: false,
    previewUrls: false,
    ...(origin
      ? {
          domains: [new URL(origin).hostname],
          placement: { mode: "smart" as const },
        }
      : {}),
    triggers: [triggers.scheduled({ schedule: "*/5 * * * *" })],
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
    env: {
      ISSUER: bindings.text(origin ?? "http://127.0.0.1:4310"),
      REGISTRY: bindings.hyperdrive({
        id: database ?? "00000000000000000000000000000000",
      }),
      SIGNING_SCHEDULE: bindings.secret(),
      STORAGE_KEY: bindings.secret(),
    },
  }),
});
