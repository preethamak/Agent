import { mkdtemp, rm } from "node:fs/promises";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { execFile, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { resolve } from "node:path";

// Only the disposable Next.js consumer. Codex-host compatibility is a separate check.
async function extracted(operation) {
  const dir = await mkdtemp(resolve(tmpdir(), "agent-mcp-package-"));
  try {
    execFileSync("tar", [
      "-xzf",
      resolve(".local/sdk/agent-mcp-0.2.0.tgz"),
      "-C",
      dir,
    ]);
    return await operation(resolve(dir, "package/packages/python-runtime"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
function environment(home, id) {
  return {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    AGENT_TEST_DB: "1",
    AGENT_TEST_HOME: home,
    AGENT_INSTALLATION: id,
    PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH,
  };
}
export async function verifyStandalone(home, installation, client, callback) {
  return extracted(async (cwd) => {
    let output;
    try {
      const result = await promisify(execFile)(
        resolve("packages/python-runtime/.venv/bin/python"),
        ["verify_website.py"],
        {
          cwd,
          timeout: 75000,
          env: {
            ...environment(home, installation),
            AGENT_CLIENT_ID: client,
            AGENT_CALLBACK: callback,
          },
        },
      );
      output = JSON.parse(result.stdout);
      if (output.status !== "verified")
        throw Error("Unexpected verifier success");
    } catch (error) {
      if (error.code !== 1 || !error.stdout) throw error;
      output = JSON.parse(error.stdout);
      if (output.status === "verified")
        throw Error("Unexpected verifier failure");
    }
    return output;
  });
}
export function withPython({ home, id }, run) {
  return extracted((cwd) => withPackage(cwd, home, id, run));
}
async function withPackage(cwd, home, id, run) {
  const child = spawn(
    resolve("packages/python-runtime/.venv/bin/python"),
    [resolve("tests/consumers/workspace.py")],
    {
      cwd,
      stdio: ["pipe", "pipe", "ignore"],
      env: environment(home, id),
    },
  );
  const closed = once(child, "close");
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  const timeout = setTimeout(() => child.kill(), 100000);
  child.stdin.on("error", () => child.kill());
  try {
    await run(null, async (name, args = {}) => {
      child.stdin.write(JSON.stringify([name, args]) + "\n");
      const { done, value } = await lines.next();
      if (done) throw Error("Python MCP client stopped during " + name);
      return JSON.parse(value);
    });
  } finally {
    child.stdin.end();
    const [code] = await closed;
    clearTimeout(timeout);
    if (code !== 0) throw Error("Workspace MCP client did not exit cleanly");
  }
}
