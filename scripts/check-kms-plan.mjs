import { parsePlan } from "../apps/issuer/kms.mjs";
import { overlapMs } from "../apps/issuer/signing.mjs";

// Deliberately offline. Never instantiate an SDK client or echo the supplied
// plan, including when JSON parsing fails.
try {
  const now = Date.now();
  const { region, keys } = parsePlan(process.env.AGENT_KMS_PLAN, now);
  const index = keys.findLastIndex((entry) => entry.at <= now);
  const active = keys[index],
    next = keys[index + 1];
  console.log(
    "Offline KMS plan check. No cloud permissions or keys were verified.",
  );
  console.log("Region", region);
  console.log("Active version", index + 1, "of", keys.length);
  if (index > 0 && now < active.at + overlapMs)
    console.log(
      "Previous public key retires",
      new Date(active.at + overlapMs).toISOString(),
    );
  if (next) {
    console.log("Next activation", new Date(next.at).toISOString());
    console.log(
      "Current public key retires",
      new Date(next.at + overlapMs).toISOString(),
    );
  } else {
    console.error(
      "No successor scheduled. Add a future key version before rollout.",
    );
    process.exitCode = 2;
  }
} catch {
  console.error(
    "Invalid AGENT_KMS_PLAN. Check key ARNs, fingerprints, region and UTC activation order.",
  );
  process.exitCode = 1;
}
