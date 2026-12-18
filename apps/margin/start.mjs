import { marginServer } from "./server.mjs";
import { once } from "node:events";
import { marginCallback } from "@agent/identity/development";

// Receive only the website's configuration over a local IPC channel. No
// registry imports, provider signing key, operator session or runtime key.
process.once("message", async ({ client, filename }) => {
  try {
    const server = marginServer({ filename, client });
    server.listen(Number(new URL(marginCallback).port), "127.0.0.1");
    await once(server, "listening");
    const close = () => {
      server.closeAllConnections();
      server.close(() => process.exit(0));
    };
    process.once("disconnect", close);
    process.once("SIGTERM", close);
    process.send({ ready: true });
  } catch {
    process.exit(1);
  }
});
