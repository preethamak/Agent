import { resolve } from "node:path";
import { Registry } from "@agent/registry";
import { serveMargin } from "./serve-margin.mjs";

const testing = process.env.AGENT_TEST_DB === "1";
const registry = new Registry(
  resolve(".local/registry/socket"),
  testing ? "agent_test" : "agent_dev",
);
try {
  const app = await serveMargin(
    registry,
    process.argv[2],
    testing ? process.env.AGENT_TEST_HOME : resolve(".local/margin"),
  );
  console.log("Margin is listening at", app.origin);
  console.log(
    "For an agent visit, run npm run margin:visit --",
    process.argv[2],
    "<installation-id>",
  );
  let closing = false;
  async function stop() {
    if (closing) return;
    closing = true;
    await app.stop();
    await registry.close();
  }
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  app.child.once("exit", stop);
  if (testing) process.send?.({ ready: true, origin: app.origin });
} catch {
  console.error(
    "Check the active Margin registration, local database and ports 4310 and 4321.",
  );
  await registry.close();
  process.exitCode = 1;
}
