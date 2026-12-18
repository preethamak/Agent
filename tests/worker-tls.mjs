import { readFileSync } from "node:fs";
import { join } from "node:path";

export function tlsOptions() {
  const directory = process.env.AGENT_TEST_SOCKET;
  if (process.env.AGENT_TEST_HTTPS !== "1") return {};
  if (!directory) throw new Error("Missing local test directory");
  return {
    https: true,
    httpsKey: readFileSync(join(directory, "tls.key"), "utf8"),
    httpsCert: readFileSync(join(directory, "tls.crt"), "utf8"),
  };
}
