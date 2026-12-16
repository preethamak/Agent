import { setTimeout as delay } from "node:timers/promises";
import { pilotOrigins } from "@agent/identity/development";

function validProvider(doc, origin) {
  if (doc?.issuer !== origin) return false;
  for (const field of [
    "authorization_endpoint",
    "token_endpoint",
    "jwks_uri",
  ]) {
    if (typeof doc[field] !== "string" || !URL.canParse(doc[field]))
      return false;
    const url = new URL(doc[field]);
    if (url.origin !== origin || url.username || url.password || url.hash)
      return false;
  }
  return [
    ["scopes_supported", "openid"],
    ["response_types_supported", "code"],
    ["code_challenge_methods_supported", "S256"],
    ["id_token_signing_alg_values_supported", "RS256"],
    ["token_endpoint_auth_methods_supported", "private_key_jwt"],
  ].every(
    ([field, required]) =>
      Array.isArray(doc[field]) && doc[field].includes(required),
  );
}

// One bounded check before an attended pilot. Never retry a sign-in or send a credential.
export async function preparePilot(
  issuer,
  { request = fetch, sleep = delay, budgetMs = 100000 } = {},
) {
  const url = new URL(issuer);
  if (url.origin !== issuer || url.protocol !== "https:")
    throw new Error("Invalid issuer");
  const signal = AbortSignal.timeout(budgetMs);
  for (let attempt = 1; attempt <= 8; attempt++) {
    let response;
    try {
      response = await request(issuer + "/.well-known/openid-configuration", {
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        credentials: "omit",
        redirect: "manual",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
    } catch (error) {
      if (signal.aborted || error.name !== "TimeoutError")
        throw new Error("Issuer unreachable");
    }
    if (response) {
      const type = response.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase();
      if (response.status === 200 && type === "application/json") {
        const doc = await response.json();
        if (!validProvider(doc, issuer))
          throw new Error("Unexpected provider metadata");
        return attempt;
      }
      await response.body?.cancel();
      if (
        ![502, 503, 504].includes(response.status) &&
        !(response.status === 200 && type === "text/html")
      )
        throw new Error("Unexpected discovery response");
    }
    if (attempt < 8)
      await sleep(Math.min(15000, 3000 * attempt), undefined, { signal });
  }
  throw new Error("Issuer still unavailable");
}

if (import.meta.main) {
  try {
    const config = pilotOrigins(
      process.env.AGENT_PILOT_ORIGIN,
      process.env.AGENT_PILOT_ISSUER,
    );
    if (!config) throw new Error();
    console.log("Checking the configured HTTPS issuer before sign-in…");
    const attempts = await preparePilot(config.issuer);
    console.log("OIDC discovery ready. Requests:", attempts);
  } catch {
    console.error(
      "Issuer unavailable or metadata mismatch. Check the configured origins and service status before starting sign-in.",
    );
    process.exitCode = 1;
  }
}
