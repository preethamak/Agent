// Both endpoints are operator configuration. Never learn either from a page.
export function pilotOrigins(consoleOrigin?: string, issuer?: string) {
  if (consoleOrigin === undefined && issuer === undefined) return undefined;
  function validate(value?: string) {
    if (!value || value.length > 261)
      throw new Error("Both pilot origins are required");
    const url = new URL(value);
    if (
      url.origin !== value ||
      url.protocol !== "https:" ||
      url.port ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(
        url.hostname,
      ) ||
      url.hostname.endsWith(".localhost")
    )
      throw new Error("Expected a canonical HTTPS pilot origin");
    return value;
  }
  if (consoleOrigin === issuer) throw new Error("Use separate pilot origins");
  return { consoleOrigin: validate(consoleOrigin), issuer: validate(issuer) };
}

export function configuredPilot() {
  if (process.env.AGENT_TEST_HTTPS === "1" && process.env.AGENT_TEST_SOCKET) {
    return {
      consoleOrigin: "https://localhost:3210",
      issuer: "https://127.0.0.1:4310",
    };
  }
  return pilotOrigins(
    process.env.AGENT_PILOT_ORIGIN,
    process.env.AGENT_PILOT_ISSUER,
  );
}

export const developmentIssuer = "http://127.0.0.1:4310";
// Keep each development site on a separate loopback host. The issuer and
// original examples already occupy .1, .2 and .3. No DNS or network probes.
export const exampleCallback = "http://127.0.0.4:4313/callback";
// The passkey example uses a single exact local address.
export const marginCallback =
  "http://margin.localhost:4321/auth/agent/callback";
// The pilot accepts one canonical return path per exact DNS host.
export function partnerCallback(value: unknown) {
  if (typeof value !== "string" || value.length > 180) return null;
  const match =
    /^https:\/\/((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})\/auth\/agent\/callback$/.exec(
      value,
    );
  if (!match || match[0] !== value) return null;
  const sector = match[1]!;
  if (
    /\.(?:localhost|internal|local|test|invalid|example|onion|arpa)$/.test(
      sector,
    ) ||
    sector.split(".").some((label) => label.startsWith("xn--"))
  )
    return null;
  return { callback: value, sector, origin: "https://" + sector };
}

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

// These are the two reviewed project aliases for this disposable rehearsal.
// They are not permanent identity origins. Never accept a deployment URL.
export function disposableVercelPilot(
  env: Record<string, string | undefined>,
  service: "console" | "issuer",
) {
  const consoleOrigin = "https://agent-wine-ten-57.vercel.app";
  const issuer = "https://agent-issuer.vercel.app";
  return (
    env.AGENT_DISPOSABLE_PILOT === "1" &&
    env.VERCEL === "1" &&
    env.VERCEL_ENV === "production" &&
    env.VERCEL_PROJECT_PRODUCTION_URL ===
      new URL(service === "console" ? consoleOrigin : issuer).hostname &&
    (service === "console"
      ? env.OPERATOR_ORIGIN === consoleOrigin && env.PILOT_ISSUER === issuer
      : env.AGENT_PILOT_ORIGIN === consoleOrigin &&
        env.AGENT_PILOT_ISSUER === issuer)
  );
}
