import { once } from "node:events";

export async function listenLocal(server, origin, dispose = async () => {}) {
  const { port, hostname } = new URL(origin);
  server.listen(
    Number(port),
    hostname === "margin.localhost" ? "127.0.0.1" : hostname,
  );
  await once(server, "listening");
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    await dispose();
    if (process.connected) process.disconnect();
  }
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
  if (process.connected) process.once("disconnect", close);
  process.send?.({ ready: true, origin });
  console.log("Listening at", origin);
}
