import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

import { pilotOrigins } from "@agent/identity/development";
const pilot = pilotOrigins(
  process.env.AGENT_PILOT_ORIGIN,
  process.env.AGENT_PILOT_ISSUER,
);
const origin = pilot?.issuer;
const database = process.env.AGENT_PILOT_HYPERDRIVE;
if (
  pilot
    ? !database || !/^[a-f0-9]{32}$/.test(database) || /^0+$/.test(database)
    : database !== undefined
)
  throw new Error("Configure both HTTPS origins and a Hyperdrive ID together");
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
