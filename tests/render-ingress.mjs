// Emulate the managed TLS boundary on loopback. Only this test harness
// replaces the managed listener address with an ephemeral local socket.
import { once } from "node:events";
import { request } from "node:http";
import { createServer } from "node:https";
import { runtimeConfig } from "../apps/issuer/node-pilot.mjs";
import { startIssuer } from "../apps/issuer/node-server.mjs";

export async function startBehindProxy({ issuer, settings, database, tls }) {
  if (!process.env.AGENT_TEST_SOCKET || issuer !== "https://127.0.0.1:4310")
    throw new Error("Isolated issuer required");
  const { ingress } = runtimeConfig({
    RENDER: "true",
    RENDER_SERVICE_TYPE: "web",
    RENDER_EXTERNAL_HOSTNAME: "pilot.onrender.com",
    AGENT_INGRESS: "render",
    PORT: "10000",
    AGENT_PILOT_ORIGIN: "https://console.pilot.example",
    AGENT_PILOT_ISSUER: "https://id.pilot.example",
    AGENT_ISSUER_JSON: JSON.stringify(settings),
    PGHOST: database.host,
    PGPORT: String(database.port),
    PGDATABASE: database.database,
    PGUSER: database.user,
    PGPASSWORD: database.password,
  });
  const origin = await startIssuer({
    issuer,
    settings,
    database,
    ingress: { ...ingress, port: 0, bind: "127.0.0.1" },
  });
  const edge = createServer(tls, (req, res) => {
    const upstream = request(
      {
        host: "127.0.0.1",
        port: origin.port,
        path: req.url,
        method: req.method,
        agent: false,
        headers: {
          ...req.headers,
          "x-forwarded-proto": "https",
          connection: "close",
        },
      },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
  });
  // A browser can hold a speculative TLS connection with no HTTP request.
  // Retiring this disposable test proxy must close those sockets as well.
  const sockets = new Set();
  edge.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  try {
    edge.listen(4310, "127.0.0.1");
    await once(edge, "listening");
  } catch (error) {
    await origin.close();
    throw error;
  }
  return {
    async close() {
      const drained = once(edge, "close");
      edge.close();
      for (const socket of sockets) socket.destroy();
      await drained;
      await origin.close();
    },
  };
}
