import { disposableVercelPilot } from "@agent/identity/development";
import { publicOrigin } from "./discovery.ts";

// Only the production deployment may opt in. A project alias is useful for
// public guides, but must never become a passkey relying party by accident.
export function vercelConfig(env: Record<string, string | undefined>) {
  const {
    OPERATOR_ORIGIN: origin,
    PILOT_ISSUER: issuer,
    PGHOST: host,
    PGUSER: user,
    PGDATABASE: database,
    PGPASSWORD: password,
  } = env;
  const port = Number(env.PGPORT ?? "5432");
  const disposable = disposableVercelPilot(env, "console");
  const signup = env.AGENT_BETA_SIGNUP ?? "open";
  if (
    env.VERCEL !== "1" ||
    env.VERCEL_ENV !== "production" ||
    env.AGENT_VERCEL_CONSOLE !== "1" ||
    (env.AGENT_DISPOSABLE_PILOT === "1" && !disposable) ||
    !origin ||
    (!disposable && publicOrigin(origin) !== origin) ||
    !issuer ||
    (!disposable && publicOrigin(issuer) !== issuer) ||
    (disposable && signup !== "open" && signup !== "invite") ||
    (disposable &&
      signup === "invite" &&
      !/^[a-f0-9]{64}$/.test(env.AGENT_PILOT_INVITE_HASH ?? "")) ||
    origin === issuer ||
    !host ||
    !/^[a-zA-Z0-9.-]+$/.test(host) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !user ||
    !database ||
    !password
  )
    return null;
  return {
    origin,
    issuer,
    disposable,
    inviteRequired: disposable && signup === "invite",
    database: { host, port, user, database, password },
  };
}

export function matchesDeployment(
  headers: Pick<Headers, "get">,
  origin?: string,
) {
  if (!origin) return false;
  const hostname = new URL(origin).host;
  return (
    headers.get("host") === hostname &&
    headers.get("x-forwarded-host") === hostname &&
    headers.get("x-forwarded-proto") === "https"
  );
}
