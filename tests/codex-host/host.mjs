// Test-only host. No model turn, user profile, global configuration or API key.
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { isDeepStrictEqual } from "node:util";

const server = "agent_local";
const python = resolve(import.meta.dirname, "../../packages/python-runtime");
const codex = join(import.meta.dirname, "node_modules/.bin/codex");

function config(installation) {
  const args = installation
    ? ["server.py", "--examples"]
    : ["test_runtime.py", "--paused"];
  const env = installation
    ? {
        AGENT_TEST_DB: "1",
        AGENT_TEST_HOME: installation.home,
        AGENT_INSTALLATION: installation.id,
        PLAYWRIGHT_BROWSERS_PATH:
          process.env.PLAYWRIGHT_BROWSERS_PATH ||
          join(homedir(), ".cache/ms-playwright"),
      }
    : {};
  return [
    "analytics.enabled = false",
    "check_for_update_on_startup = false",
    "[mcp_servers." + server + "]",
    "command = " + JSON.stringify(join(python, ".venv/bin/python")),
    "cwd = " + JSON.stringify(python),
    "args = " + JSON.stringify(args),
    "startup_timeout_sec = 15",
    "tool_timeout_sec = 35",
    "[mcp_servers." + server + ".env]",
    ...Object.entries(env).map(
      ([key, value]) => key + " = " + JSON.stringify(value),
    ),
  ].join("\n");
}

// Sequential requests only. Never include RPC payloads in errors or approve
// requests from the host. Only the configured local tools are needed.
function connection(child) {
  const replies = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  let sequence = 0;
  const send = (message) => child.stdin.write(JSON.stringify(message) + "\n");
  async function request(method, params) {
    const id = ++sequence;
    const deadline = setTimeout(() => child.kill("SIGTERM"), 40000);
    try {
      send({ id, method, params });
      for (;;) {
        const { done, value } = await replies.next();
        if (done) throw new Error("Host closed during " + method);
        let message;
        try {
          message = JSON.parse(value);
        } catch {
          throw new Error("Invalid host response");
        }
        if ("method" in message) {
          if ("id" in message) throw new Error("Unexpected host request");
          continue;
        }
        if (message.id !== id || !message.result || message.error)
          throw new Error("Host failed at " + method);
        return message.result;
      }
    } finally {
      clearTimeout(deadline);
    }
  }
  return { send, request };
}

export function toolOutput(result) {
  const { structuredContent, content, isError } = result;
  if (
    isError ||
    !structuredContent ||
    content?.length !== 1 ||
    content[0].type !== "text"
  )
    throw new Error("MCP result unavailable");
  let text;
  try {
    text = JSON.parse(content[0].text);
  } catch {
    throw new Error("Invalid MCP text");
  }
  if (!isDeepStrictEqual(text, structuredContent))
    throw new Error("Inconsistent MCP result");
  return structuredContent;
}

export async function withHost(installation, run) {
  const home = await mkdtemp(join(tmpdir(), "agent-codex-"));
  try {
    await writeFile(join(home, "config.toml"), config(installation), {
      mode: 0o600,
    });
    const child = spawn(codex, ["app-server"], {
      cwd: home,
      stdio: ["pipe", "pipe", "ignore"],
      env: {
        PATH: [dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
        HOME: home,
        CODEX_HOME: home,
      },
    });
    const closed = new Promise((resolve) => child.once("close", resolve));
    child.stdin.on("error", () => child.kill());
    child.once("error", () => child.stdin.destroy());
    try {
      const { send, request } = connection(child);
      await request("initialize", {
        clientInfo: {
          name: "agent_portability",
          title: "Agent portability",
          version: "0.1.0",
        },
      });
      send({ method: "initialized" });
      const { thread } = await request("thread/start", {
        cwd: home,
        ephemeral: true,
        sandbox: "read-only",
      });
      if (!thread?.ephemeral || !thread.id)
        throw new Error("Ephemeral thread unavailable");
      const threadId = thread.id;
      const { data } = await request("mcpServerStatus/list", {
        threadId,
        serverName: server,
        detail: "toolsAndAuthOnly",
      });
      const entry = data[0];
      if (
        data.length !== 1 ||
        entry.name !== server ||
        entry.httpOrigin ||
        entry.toolsError ||
        entry.serverInfo?.name !== "Continue with Agent"
      )
        throw new Error("Local MCP server unavailable");
      const tools = Object.keys(entry.tools).sort();
      const call = async (tool, args = {}) => {
        if (!tools.includes(tool)) throw new Error("Unknown tool");
        return toolOutput(
          await request("mcpServer/tool/call", {
            threadId,
            server,
            tool,
            arguments: args,
          }),
        );
      };
      return await run(tools, call);
    } finally {
      child.stdin.end();
      const stop = setTimeout(() => child.kill(), 3000);
      try {
        await closed;
      } finally {
        clearTimeout(stop);
      }
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}
