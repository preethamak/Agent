// Invoke only in the deployment step. Never pass DOPPLER_TOKEN to a Worker.
import { parseDsn, report } from "./sentry.mjs";

const project = "agent";
const configs = new Map([["production","prd"], ["staging","stg"], ["development","dev"]]);

export async function settings(env, stage) {
  const config = configs.get(stage);
  if (!config || !env.DOPPLER_TOKEN?.startsWith("dp.st.")) {
    throw new Error("Expected a read-only Doppler service token and a known environment");
  }
  const url = new URL("https://api.doppler.com/v3/configs/config/secret");
  url.search = new URLSearchParams({ project, config, name: "SENTRY_DSN" }).toString();
  try {
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + env.DOPPLER_TOKEN, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error();
    const data = await response.json();
    const dsn = data?.value?.computed;
    if (data?.name !== "SENTRY_DSN" || !parseDsn(dsn)) throw new Error();
    return {
      SENTRY_DSN: dsn,
      SENTRY_ENVIRONMENT: stage,
      ...(/^[0-9a-f]{40}$/.test(env.GITHUB_SHA || "") ? { SENTRY_RELEASE: env.GITHUB_SHA } : {}),
    };
  } catch {
    throw new Error("Could not retrieve a valid Sentry DSN for " + project + "/" + config);
  }
}

if (import.meta.main) {
  const [action, stage] = process.argv.slice(2);
  if (action !== "verify") throw new Error("Usage: doppler.mjs verify <environment>");
  const accepted = await report(await settings(process.env, stage), "verification");
  if (!accepted) throw new Error("Sentry did not accept the synthetic verification event");
  console.log("Sentry accepted a synthetic verification event for " + project + "/" + stage);
}
