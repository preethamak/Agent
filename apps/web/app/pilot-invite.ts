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

// A process-local burst limit. The digest is never logged or sent to a client.
// Vercel instances do not share this cache.
const windows = new Map<string, { until: number; count: number }>();
export function allowSignupAttempt(network: string, now = Date.now()) {
  const key = createHash("sha256").update(network).digest("hex");
  const current = windows.get(key);
  if (current && now < current.until) {
    if (current.count >= 8) return false;
    current.count++;
    return true;
  }
  if (windows.size >= 4096) {
    for (const [id, entry] of windows)
      if (now >= entry.until) windows.delete(id);
    if (windows.size >= 4096) return false;
  }
  windows.set(key, { until: now + 60000, count: 1 });
  return true;
}
