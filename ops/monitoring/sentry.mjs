// Server only. Construct a new, closed event rather than serializing an
// exception or request. This module is also used at deployment time.
const dsnPattern = /^https:\/\/([a-f0-9]{32})@(o\d+\.ingest(?:\.[a-z0-9-]+)?\.sentry\.io)\/([1-9]\d*)$/;

export function parseDsn(value) {
  if (typeof value !== "string" || value.length > 200) return;
  const match = dsnPattern.exec(value);
  if (!match) return;
  const [, key, host, project] = match;
  return { key, endpoint: `https://${host}/api/${project}/envelope/` };
}

const product = "agent";
const areas = new Set(["issuer", "console", "verification"]);
const stages = new Set(["development", "staging", "production"]);
const cooldowns = new Map();
let pausedUntil = 0;

function respectLimits(response, now) {
  // Conservative across categories. No queues or retries after a rejection.
  const limits = (response.headers.get("x-sentry-rate-limits") || "")
    .split(",").map(rule => Number(rule.split(":")[0]));
  limits.push(Number(response.headers.get("retry-after")));
  if (response.status === 429) limits.push(60);
  for (const seconds of limits) {
    if (Number.isFinite(seconds) && seconds > 0) {
      pausedUntil = Math.max(pausedUntil, now + Math.ceil(seconds * 1000));
    }
  }
}

// A per-isolate burst guard, never a global guarantee of remaining quota.
export async function report(config, area, status) {
  try {
    const destination = parseDsn(config?.SENTRY_DSN);
    const stage = config?.SENTRY_ENVIRONMENT;
    if (!destination || !stages.has(stage) || !areas.has(area)) return false;
    const code = Number.isInteger(status) && status >= 500 && status < 600
      ? String(status) : area === "verification" ? "check" : "failure";
    const id = stage + "/" + area;
    const now = Date.now();
    if (now < pausedUntil || now < (cooldowns.get(id) || 0)) return false;
    cooldowns.set(id, now + 15 * 60_000);
    const eventId = crypto.randomUUID().replaceAll("-", "");
    const release = config.SENTRY_RELEASE;
    const event = {
      event_id: eventId,
      timestamp: now / 1000,
      platform: "javascript",
      level: area === "verification" ? "info" : "error",
      environment: stage,
      ...(typeof release === "string" && /^[a-f0-9]{40}$/.test(release) ? { release } : {}),
      message: `${product} / ${area} / ${code}`,
      tags: { product, area, code },
      fingerprint: [product, area, code],
    };
    const body = [
      { event_id: eventId, sent_at: new Date(now).toISOString() },
      { type: "event" },
      event,
    ].map(item => JSON.stringify(item)).join("\n") + "\n";
    const response = await fetch(destination.endpoint, {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${destination.key}`,
      },
      body,
      signal: AbortSignal.timeout(1800),
    });
    respectLimits(response, Date.now());
    return response.ok;
  } catch {
    // Do not expose credentials in errors or change the monitored request.
    return false;
  }
}
