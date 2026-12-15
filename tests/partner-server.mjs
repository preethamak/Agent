import { readFileSync } from "node:fs";
import { join } from "node:path";
import { connectLocal } from "@agent/identity/local";
import { journalServer } from "../examples/journal.mjs";

const directory = process.env.AGENT_TEST_SOCKET;
if (process.env.AGENT_TEST_HTTPS !== "1" || !directory || !process.send)
  throw new Error("Requires the local HTTPS rehearsal");
const engine = process.env.AGENT_WEBSITE_SDK ?? "node";
const auth =
  engine === "node"
    ? await connectLocal(process.argv[2])
    : await (
        await import("./consumers/native.mjs")
      ).nativeClient(process.argv[2], engine);
const { origin } = new URL(auth.callback);
if (origin !== "https://partner.example.org")
  throw new Error("Unexpected origin");
const server = journalServer({
  auth,
  callback: auth.callback,
  filename: join(directory, "partner.sqlite"),
  tls: {
    cert: readFileSync(join(directory, "tls.crt")),
    key: readFileSync(join(directory, "tls.key")),
  },
});
server.listen(4456, "127.0.0.1", () => process.send({ ready: true, origin }));
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server.close(() => {
    if (process.connected) process.disconnect();
  });
  server.closeAllConnections();
}
process.once("SIGTERM", stop);
process.once("disconnect", stop);
