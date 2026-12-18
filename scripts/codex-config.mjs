// Print a reviewable snippet only. Never read enrollment data or edit a host profile.
import { accessSync, constants } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
if (
  args.length > 1 ||
  (args.length === 1 && !["--examples", "--workspace"].includes(args[0]))
) {
  console.error(
    "Usage: npm run --silent python:codex [-- --examples|--workspace]",
  );
  process.exit(2);
}

const folder = resolve(import.meta.dirname, "../packages/python-runtime");
const python = join(folder, ".venv/bin/python");
const server = join(folder, "server.py");
try {
  accessSync(python, constants.X_OK);
  accessSync(server, constants.R_OK);
} catch {
  console.error("Run npm run python:setup in the project root first.");
  process.exit(1);
}

// The host forwards the public installation selector and origins. The connector
// resolves the private key locally when the server starts.
console.log(
  [
    "[mcp_servers.agent_local]",
    "command = " + JSON.stringify(python),
    "args = " + JSON.stringify([server, ...args]),
    "cwd = " + JSON.stringify(folder),
    'env_vars = ["AGENT_INSTALLATION", "AGENT_PILOT_ORIGIN", "AGENT_PILOT_ISSUER"]',
    "startup_timeout_sec = 15",
    "tool_timeout_sec = 35",
  ].join("\n"),
);
