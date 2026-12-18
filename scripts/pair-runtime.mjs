import { createInterface } from "node:readline/promises";
import { pairRuntime } from "../packages/runtime/local.mjs";

const input = createInterface({ input: process.stdin, output: process.stdout });
try {
  const id = await input.question("Pairing request ID: ");
  const setup = await pairRuntime(
    id.trim(),
    process.env.AGENT_TEST_DB === "1"
      ? { test: true, directory: process.env.AGENT_TEST_HOME }
      : undefined,
  );
  console.log("Awaiting owner approval");
  console.log("Installation", setup.installation);
  console.log("Sites", setup.sites.join(", "));
  console.log("Fingerprint", setup.fingerprint);
  console.log("Check the fingerprint in the console before approving.");
} catch {
  console.error(
    "Pairing unavailable. Check the request, start a new one if needed, and retry.",
  );
  process.exitCode = 1;
} finally {
  input.close();
}
