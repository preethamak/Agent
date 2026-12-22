import { randomBytes, createHash } from "node:crypto";

// One in-flight sign-in per browser, shared by both methods. Completing one
// consumes that attempt. A service restart expires sessions but keeps books.
export function ephemeralStore(seconds, clock = Date.now) {
  const records = new Map();
  const digest = (token) => createHash("sha256").update(token).digest("hex");
  const purge = setInterval(() => {
    for (const [id, record] of records)
      if (record.until <= clock()) records.delete(id);
  }, 60000);
  purge.unref();
  function read(token, consume = false) {
    if (!token) return null;
    const key = digest(token),
      record = records.get(key);
    if (!record) return null;
    if (consume || record.until <= clock()) records.delete(key);
    return record.until > clock() ? record.value : null;
  }
  return {
    read,
    seconds,
    // Hold only the digest when another, shorter-lived action needs a live session.
    active(token) {
      const id = digest(token);
      return () => (records.get(id)?.until ?? 0) > clock();
    },
    discard(predicate) {
      for (const [id, item] of records)
        if (predicate(item.value)) records.delete(id);
    },
    put(value, ttl = seconds) {
      if (!Number.isInteger(ttl) || ttl < 1 || ttl > seconds)
        throw new RangeError("Invalid record lifetime");
      const token = randomBytes(32).toString("hex");
      records.set(digest(token), { until: clock() + ttl * 1000, value });
      return token;
    },
    close() {
      clearInterval(purge);
      records.clear();
    },
  };
}
