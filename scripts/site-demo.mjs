import { resolve } from "node:path";
import { Registry } from "@agent/registry";
import { serveExample } from "./serve-example.mjs";
const testing = process.env.AGENT_TEST_DB === "1";
const db = new Registry(
  resolve(".local/registry/socket"),
  testing ? "agent_test" : "agent_dev",
);
try {
  const site = await serveExample(
    db,
    process.argv[2],
    testing ? process.env.AGENT_TEST_HOME : resolve(".local/journals"),
  );
  process.send?.({ ready: true, origin: site.origin });
  console.log("Running the private journal at", site.origin);
  console.log(
    "In another terminal run npm run site:visit --",
    process.argv[2],
    "<installation-id>",
  );
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    await site.stop();
    await db.close();
  }
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
} catch {
  console.error(
    "Check the active client ID, database and local ports before starting the example.",
  );
  await db.close();
  process.exitCode = 1;
}
