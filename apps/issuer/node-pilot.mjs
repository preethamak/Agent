import "../../ops/monitoring/issuer.mjs";
import { X509Certificate } from "node:crypto";
import { constants } from "node:fs";
import { open, readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pilotOrigins } from "@agent/identity/development";
import { startIssuer } from "./node-server.mjs";

export function runtimeConfig(env) {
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
  const base = {
    issuer: pilot.issuer,
    database: {
      host: env.PGHOST,
      port,
      database: env.PGDATABASE,
      user: env.PGUSER,
      password: env.PGPASSWORD,
    },
  };
  if (env.AGENT_INGRESS === "render") {
    const listen = Number(env.PORT);
    if (
      env.RENDER !== "true" ||
      env.RENDER_SERVICE_TYPE !== "web" ||
      !/^[a-z0-9-]+\.onrender\.com$/.test(env.RENDER_EXTERNAL_HOSTNAME ?? "") ||
      !Number.isInteger(listen) ||
      listen < 1024 ||
      listen > 65535 ||
      !env.AGENT_ISSUER_JSON ||
      env.AGENT_TLS_CERT ||
      env.AGENT_TLS_KEY ||
      env.AGENT_ISSUER_FILE
    )
      throw new Error("Incomplete Render service configuration");
    return {
      ...base,
      ingress: {
        port: listen,
        bind: "0.0.0.0",
        healthHost: env.RENDER_EXTERNAL_HOSTNAME,
      },
    };
  }
  if (env.AGENT_INGRESS !== undefined || env.AGENT_ISSUER_JSON !== undefined)
    throw new Error("Unknown or mixed issuer configuration");
  for (const path of [
    env.AGENT_ISSUER_FILE,
    env.AGENT_TLS_KEY,
    env.AGENT_TLS_CERT,
  ])
    if (!path || !isAbsolute(path))
      throw new Error("Absolute file paths required");
  return {
    ...base,
    settingsFile: env.AGENT_ISSUER_FILE,
    keyFile: env.AGENT_TLS_KEY,
    certFile: env.AGENT_TLS_CERT,
  };
}

export async function privateFile(path) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = await file.stat();
    if (
      !info.isFile() ||
      info.uid !== process.getuid() ||
      (info.mode & 0o077) !== 0
    )
      throw new Error("Expected an owner-only file");
    return await file.readFile("utf8");
  } finally {
    await file.close();
  }
}

async function listenerKeys(options) {
  const tls = {
    key: await privateFile(options.keyFile),
    cert: await readFile(options.certFile),
  };
  const certificate = new X509Certificate(tls.cert);
  const now = Date.now();
  if (
    !certificate.checkHost(new URL(options.issuer).hostname, {
      subject: "never",
    }) ||
    now < certificate.validFromDate.getTime() ||
    now >= certificate.validToDate.getTime()
  )
    throw new Error();
  return tls;
}

if (import.meta.main) {
  let stage = "runtime";
  try {
    if (
      !process.release.lts ||
      process.versions.node.split(".")[0] !== "24" ||
      process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
    )
      throw new Error();
    stage = "configuration";
    const options = runtimeConfig(process.env);
    stage = "issuer and TLS files";
    const settings = JSON.parse(
      options.ingress
        ? process.env.AGENT_ISSUER_JSON
        : await privateFile(options.settingsFile),
    );
    const tls = options.ingress ? undefined : await listenerKeys(options);
    stage = "database, key schedule and listener";
    const { close } = await startIssuer({ ...options, settings, tls });
    const stop = () =>
      close().catch(() => {
        process.exitCode = 1;
      });
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
    console.log(
      options.ingress
        ? "Node issuer ready behind Render TLS"
        : "Node issuer ready on private TLS listener",
    );
  } catch {
    console.error("Issuer startup failed during " + stage);
    process.exitCode = 1;
  }
}
