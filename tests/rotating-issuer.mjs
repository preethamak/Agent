import { startIssuer } from "../scripts/issuer-dev.mjs";
import { rotationMs, overlapMs } from "../apps/issuer/signing.mjs";

// Only the signing schedule uses this clock. Cookies, OIDC lifetimes and
// the independently installed consumers continue to use wall-clock time.
if (process.env.AGENT_TEST_DB !== "1" || !process.send)
  throw new Error("Test issuer requires an isolated test registry and IPC");
let time = Date.now() - rotationMs - overlapMs;
const refresh = await startIssuer(() => time);
process.on("message", async (step) => {
  if (step !== "rotate" && step !== "retire")
    throw new Error("Unexpected issuer step");
  time += step === "rotate" ? rotationMs : overlapMs;
  const updating = refresh();
  if (!updating || updating !== refresh())
    throw new Error("Expected one shared update");
  await updating;
  process.send({ completed: step });
});
