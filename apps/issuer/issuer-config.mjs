import { pilotOrigins } from "@agent/identity/development";
export function issuerConfig(env) {
  const pilot = pilotOrigins(env.AGENT_PILOT_ORIGIN, env.AGENT_PILOT_ISSUER);
  if (!pilot) throw new Error("Missing pilot origins");
  const port = Number(env.PGPORT ?? "5432");
  if (
    !env.PGHOST ||
    !/^[a-zA-Z0-9.-]+$/.test(env.PGHOST) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !env.PGUSER ||
    !env.PGPASSWORD ||
    !env.PGDATABASE
  )
    throw new Error("Missing PostgreSQL configuration");
  return {
    issuer: pilot.issuer,
    database: {
      host: env.PGHOST,
      port,
      database: env.PGDATABASE,
      user: env.PGUSER,
      password: env.PGPASSWORD,
    },
  };
}
