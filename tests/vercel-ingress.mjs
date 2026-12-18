// Run the packaged Node function with disposable TLS and the restricted PG role.
// This exercises the handler, not Vercel's network or production settings.
import { once } from "node:events";
import { createServer } from "node:https";
import { vercelHandler } from "../apps/issuer/.vercel/output/functions/issuer.func/index.mjs";

export async function startVercel({ issuer, settings, database, tls }) {
  if (!process.env.AGENT_TEST_SOCKET || issuer !== "https://127.0.0.1:4310")
    throw new Error("Isolated issuer required");
  const runtime = vercelHandler(() => ({ issuer, settings, database }));
  const server = createServer(tls, (req, res) => {
    req.headers["x-forwarded-host"] = req.headers.host;
    req.headers["x-forwarded-proto"] = "https";
    return runtime.handle(req, res);
  });
  const sockets = new Set();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  server.listen(4310, "127.0.0.1");
  await once(server, "listening");
  return {
    async close() {
      const drained = once(server, "close");
      server.close();
      for (const socket of sockets) socket.destroy();
      await drained;
      await runtime.close();
    },
  };
}
