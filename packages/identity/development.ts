export const developmentIssuer = "http://127.0.0.1:4310";
// Keep each development site on a separate loopback host. The issuer and
// original examples already occupy .1, .2 and .3. No DNS or network probes.
export const exampleCallback = "http://127.0.0.4:4313/callback";
// The passkey example uses a single exact local address.
export const marginCallback =
  "http://margin.localhost:4321/auth/agent/callback";
export function developmentCallback(value: unknown) {
  if (value === marginCallback) {
    const url = new URL(value);
    return { callback: value, origin: url.origin, sector: url.hostname };
  }
  if (
    typeof value !== "string" ||
    value.length > 180 ||
    !/^http:\/\/127\.0\.0\.(?:[4-9]|[1-9][0-9]):[1-9][0-9]{3,4}(?:\/[A-Za-z0-9_-]+)+$/.test(
      value,
    )
  )
    return null;
  try {
    const url = new URL(value);
    if (
      url.href !== value ||
      Number(url.port) < 1024 ||
      ["/auth/agent/start", "/workspace", "/logout", "/pending"].includes(
        url.pathname,
      )
    )
      return null;
    return { callback: value, origin: url.origin, sector: url.hostname };
  } catch {
    return null;
  }
}
