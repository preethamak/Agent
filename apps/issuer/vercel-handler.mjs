import { disposableVercelPilot } from "@agent/identity/development";
import { issuerConfig } from "./issuer-config.mjs";
import { createIssuerService } from "./node-server.mjs";

// Only the explicitly activated Production project may serve identities.
// Never infer an issuer from the deployment alias or a request header.
export function vercelConfig(env) {
  if (
    env.VERCEL !== "1" ||
    env.VERCEL_ENV !== "production" ||
    env.AGENT_VERCEL_ISSUER !== "1" ||
    env.AGENT_INGRESS ||
    env.AGENT_TLS_CERT ||
    env.AGENT_TLS_KEY ||
    env.AGENT_ISSUER_FILE ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
    process.versions.node.split(".")[0] !== "24"
  )
    throw new Error("Issuer unavailable");
  const base = issuerConfig(env);
  if (
    env.AGENT_DISPOSABLE_PILOT === "1" &&
    !disposableVercelPilot(env, "issuer")
  )
    throw new Error("Expected reviewed beta aliases");
  if (
    !disposableVercelPilot(env, "issuer") &&
    [base.issuer, env.AGENT_PILOT_ORIGIN].some((url) =>
      /(?:^|\.)(?:localhost|local|internal|invalid|test|github\.dev|workers\.dev|pages\.dev|vercel\.app)$/.test(
        new URL(url).hostname,
      ),
    )
  )
    throw new Error("Permanent origins required");
  return { ...base, settings: JSON.parse(env.AGENT_ISSUER_JSON) };
}

export function vercelHandler(configure, connect = createIssuerService) {
  let pending;
  // Warm invocations share initialization. A failed cold start can recover.
  async function handle(req, res) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    try {
      const options = configure();
      if (
        req.headers.host !== new URL(options.issuer).host ||
        req.headers["x-forwarded-host"] !== req.headers.host
      ) {
        res.writeHead(421);
        return res.end();
      }
      if (req.headers["x-forwarded-proto"] !== "https") {
        res.writeHead(400);
        return res.end();
      }
      pending ??= connect({ ...options, ingress: {}, maxConnections: 2 }).catch(
        (error) => {
          pending = undefined;
          throw error;
        },
      );
      const service = await pending;
      return await service.handle(req, res);
    } catch {
      if (!res.headersSent) res.writeHead(503);
      res.end();
    }
  }
  return {
    handle,
    async close() {
      const service = await pending;
      await service?.close();
    },
  };
}
const runtime = vercelHandler(() => vercelConfig(process.env));
export default runtime.handle;
