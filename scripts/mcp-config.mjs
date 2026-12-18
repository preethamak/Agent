// Print a private, reviewable fragment. Do not modify any host profile.
import { accessSync, constants } from "node:fs";
import { resolve, join } from "node:path";
import { validId } from "@agent/registry/proof";
import { pilotOrigins } from "@agent/identity/development";

const [client, ...extra] = process.argv.slice(2);
if (
  (extra.length && (extra.length !== 1 || extra[0] !== "--workspace")) ||
  !["claude", "opencode", "opencode-v2", "openclaw"].includes(client)
) {
  console.error(
    "Use npm run --silent mcp:config -- claude|opencode|opencode-v2|openclaw [--workspace]",
  );
  process.exit(2);
}
const root = resolve(import.meta.dirname, "../packages/python-runtime");
const command = join(root, ".venv/bin/python");
const args = [join(root, "server.py"), ...extra];
const id = process.env.AGENT_INSTALLATION;
let origins;
try {
  accessSync(command, constants.X_OK);
  accessSync(args[0], constants.R_OK);
  if (id !== undefined && !validId(id)) throw Error();
  origins = pilotOrigins(
    process.env.AGENT_PILOT_ORIGIN,
    process.env.AGENT_PILOT_ISSUER,
  );
  if (!id && !origins) throw Error();
} catch {
  console.error(
    "Run python:setup, select a paired AGENT_INSTALLATION and check both public pilot origins.",
  );
  process.exit(1);
}
const env = { AGENT_INSTALLATION: id };
if (origins) {
  env.AGENT_PILOT_ORIGIN = origins.consoleOrigin;
  env.AGENT_PILOT_ISSUER = origins.issuer;
}
const local = { command, args, env };
const opencode = {
  type: "local",
  command: [command, ...args],
  environment: env,
};
const profiles = {
  claude: { mcpServers: { agent_local: { type: "stdio", ...local } } },
  opencode: { mcp: { agent_local: { ...opencode, timeout: 35000 } } },
  "opencode-v2": { mcp: { servers: { agent_local: opencode } } },
  openclaw: { mcp: { servers: { agent_local: local } } },
};
console.log(JSON.stringify(profiles[client], null, 2));
