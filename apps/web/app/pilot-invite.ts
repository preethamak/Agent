import { createHash, timingSafeEqual } from "node:crypto";

// A high-entropy, operator-held invitation; never include it in client bundles.
export function validPilotInvite(value: unknown, expected?: string) {
  return (
    typeof value === "string" &&
    /^[a-f0-9]{64}$/.test(value) &&
    typeof expected === "string" &&
    /^[a-f0-9]{64}$/.test(expected) &&
    timingSafeEqual(
      createHash("sha256").update(value).digest(),
      Buffer.from(expected, "hex"),
    )
  );
}
