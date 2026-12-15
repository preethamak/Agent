import { join } from "node:path";
import { startManagedIssuer } from "../scripts/issuer-kms.mjs";
import { home, testing } from "../packages/identity/development-files.mjs";
import { rotationMs, overlapMs } from "../apps/issuer/signing.mjs";
import { simulateKms, epoch } from "./kms-simulator.mjs";

if (!testing || !process.send)
  throw new Error("Requires the isolated test harness");
const simulated = await simulateKms(join(home, "simulated-kms"));
let time = epoch;
if (process.argv[2] === "retired") time += rotationMs + overlapMs;
await startManagedIssuer(
  JSON.stringify(simulated.plan),
  () => time,
  simulated.createClient,
);

// The test changes only the clock. The live HTTP request must cause the
// actual provider to select the next key at the activation boundary.
let outageStart;
process.on("message", (step) => {
  switch (step) {
    case "offline":
      outageStart = simulated.requests.length;
      simulated.fault = "offline";
      break;
    case "recover":
      if (
        !simulated.requests
          .slice(outageStart)
          .some((r) => r.operation === "Sign")
      )
        throw new Error("No sign attempt reached the unavailable service");
      simulated.fault = null;
      break;
    case "rotate":
      time += rotationMs;
      break;
    case "retire":
      if (
        simulated.requests.findLast((r) => r.operation === "Sign")?.arn !==
        simulated.plan[1].arn
      )
        throw new Error(
          "The replacement key never signed an identity response",
        );
      time += overlapMs;
      break;
    default:
      throw new Error("Unexpected test step");
  }
  process.send({ completed: step });
});
