import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { marginCallback } from "@agent/identity/development";
import {
  developmentClient,
  createTestIssuer,
  issuer,
} from "../apps/issuer/fixture.mjs";

const appDirectory = fileURLToPath(new URL("../apps/margin/", import.meta.url));

export async function serveMargin(registry, id, directory) {
  const app = await developmentClient(registry, id);
  if (app.redirect_uris[0] !== marginCallback)
    throw new Error("Register the exact Margin callback first.");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const provider = createTestIssuer([app], registry);
  provider.listen(Number(new URL(issuer).port), "127.0.0.1");
  await once(provider, "listening");
  let child;
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const done = once(child, "exit");
      child.kill("SIGTERM");
      await done;
    }
    provider.closeAllConnections();
    await new Promise((done) => provider.close(done));
  }
  try {
    child = fork(join(appDirectory, "start.mjs"), [], {
      cwd: appDirectory,
      env: { NODE_ENV: "development" },
      execArgv: [],
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    });
    const wait = once(child, "message", { signal: AbortSignal.timeout(10000) });
    child.send({
      filename: join(directory, id + ".sqlite"),
      client: { issuer, id, secret: app.client_secret },
    });
    const [message] = await wait;
    if (!message.ready) throw new Error("Website failed to start");
    return { stop, origin: new URL(marginCallback).origin, child };
  } catch (e) {
    await stop();
    throw e;
  }
}
