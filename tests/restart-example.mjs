import { fork } from "node:child_process";
import { once } from "node:events";

// Restart through the same launcher a developer uses, with only the test
// registry and a temporary website data directory.
export async function restartExample(launcher, id, directory) {
  const child = fork(launcher, id ? [id] : [], {
    env: { ...process.env, AGENT_TEST_DB: "1", AGENT_TEST_HOME: directory },
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const done = once(child, "exit");
    child.kill("SIGTERM");
    await done;
  };
  try {
    const [result] = await once(child, "message", {
      signal: AbortSignal.timeout(10000),
    });
    if (!result.ready) throw new Error("Example startup failed");
    async function step(name) {
      const result = once(child, "message", {
        signal: AbortSignal.timeout(15000),
      });
      child.send(name);
      const [reply] = await result;
      if (reply.completed !== name) throw new Error("Example step failed");
    }
    return { origin: result.origin, stop, step };
  } catch (e) {
    await stop();
    throw e;
  }
}
