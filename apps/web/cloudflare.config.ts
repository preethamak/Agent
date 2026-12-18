import { bindings, defineConfig, defineWorker } from "cf/config";

import { pilotOrigins } from "@agent/identity/development";
const pilot = pilotOrigins(
  process.env.AGENT_PILOT_ORIGIN,
  process.env.AGENT_PILOT_ISSUER,
);
const origin = pilot?.consoleOrigin;
const database = process.env.AGENT_PILOT_HYPERDRIVE;
if (
  pilot
    ? !database || !/^[a-f0-9]{32}$/.test(database) || /^0+$/.test(database)
    : database !== undefined
)
  throw new Error("Configure both HTTPS origins and a Hyperdrive ID together");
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
      PILOT_ISSUER: bindings.text(pilot?.issuer ?? ""),
      OPERATOR_ORIGIN: bindings.text(origin ?? "http://localhost:3210"),
      REGISTRY: bindings.hyperdrive({
        id: database ?? "00000000000000000000000000000000",
      }),
    },
  }),
});
