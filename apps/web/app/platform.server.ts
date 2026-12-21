import "server-only";
import { resolve } from "node:path";
import { Registry } from "@agent/registry";
import { matchesDeployment, vercelConfig } from "./vercel";

const vercel = process.env.VERCEL === "1" || !!process.env.VERCEL_ENV;
const config = vercelConfig(process.env);
export const inviteRequired = config?.inviteRequired === true;
export const disposablePilot = config?.disposable === true;
export const workerOrigin = config?.origin;
export const pilotIssuer = config?.issuer;
export const pilotCommand = config
  ? "export AGENT_PILOT_ORIGIN=" +
    config.origin +
    " AGENT_PILOT_ISSUER=" +
    config.issuer
  : undefined;

export function allowConsole(headers: Pick<Headers, "get">) {
  if (vercel) return matchesDeployment(headers, workerOrigin);
  return !headers.get("host")?.toLowerCase().endsWith(".vercel.app");
}

export const db = config
  ? Registry.hosted(config.database)
  : vercel
    ? new Registry(() => {
        throw new Error("Console unavailable");
      })
    : new Registry(
        resolve(process.cwd(), "../../.local/registry/socket"),
        process.env.AGENT_TEST_DB === "1" ? "agent_test" : "agent_dev",
      );
