import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { resolve } from "node:path";

// Only the disposable Next.js consumer. Codex-host compatibility is a separate check.
export async function withPython({ home, id }, run) {
  const dir = await mkdtemp(resolve(tmpdir(), "agent-mcp-package-"));
  try {
    execFileSync("tar", [
      "-xzf",
      resolve(".local/sdk/agent-mcp-0.1.0.tgz"),
      "-C",
      dir,
    ]);
    return await withPackage(
      resolve(dir, "package/packages/python-runtime"),
      home,
      id,
      run,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
async function withPackage(cwd, home, id, run) {
  const child = spawn(
    resolve("packages/python-runtime/.venv/bin/python"),
    [resolve("tests/consumers/workspace.py")],
    {
      cwd,
      stdio: ["pipe", "pipe", "ignore"],
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        AGENT_TEST_DB: "1",
        AGENT_TEST_HOME: home,
        AGENT_INSTALLATION: id,
        PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH,
      },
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
