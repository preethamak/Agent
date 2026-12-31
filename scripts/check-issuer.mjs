import { pilotOrigins } from "@agent/identity/development";

class ProfileError extends Error {}

async function read(url, get) {
  const response = await get(url, {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (response.status !== 200) throw new ProfileError("Document unavailable");
  return response.json();
}

// Check this project's hosted profile before a cutover. Only the configured
// origin and a validated same-origin public key endpoint receive requests.
export async function checkIssuer(consoleOrigin, issuer, get = fetch) {
  if (!pilotOrigins(consoleOrigin, issuer))
    throw new ProfileError("Missing pilot origins");
  const metadata = await read(
    issuer + "/.well-known/openid-configuration",
    get,
  );
  if (metadata.issuer !== issuer) throw new ProfileError("Issuer mismatch");
  for (const field of [
    "authorization_endpoint",
    "token_endpoint",
    "jwks_uri",
  ]) {
    const endpoint = new URL(metadata[field]);
    if (
      endpoint.origin !== issuer ||
      endpoint.username ||
      endpoint.password ||
      endpoint.hash
    )
      throw new ProfileError("Unexpected endpoint: " + field);
  }
  for (const [field, value] of Object.entries({
    response_types_supported: "code",
    code_challenge_methods_supported: "S256",
    token_endpoint_auth_methods_supported: "private_key_jwt",
    token_endpoint_auth_signing_alg_values_supported: "ES256",
    id_token_signing_alg_values_supported: "RS256",
  })) {
    if (!Array.isArray(metadata[field]) || !metadata[field].includes(value))
      throw new ProfileError("Missing capability: " + field);
  }
  const { keys } = await read(metadata.jwks_uri, get);
  if (
    !Array.isArray(keys) ||
    !keys.length ||
    new Set(keys.map((key) => key.kid)).size !== keys.length ||
    !keys.every(
      (key) =>
        typeof key.kid === "string" &&
        key.kid &&
        key.use === "sig" &&
        key.kty === "RSA" &&
        key.alg === "RS256" &&
        typeof key.n === "string" &&
        key.n &&
        typeof key.e === "string" &&
        key.e &&
        Object.keys(key).every((name) =>
          ["kty", "kid", "alg", "use", "n", "e"].includes(name),
        ),
    )
  )
    throw new ProfileError("Unexpected public signing keys");
  return keys.length;
}

if (import.meta.main) {
  try {
    const count = await checkIssuer(
      process.env.AGENT_PILOT_ORIGIN,
      process.env.AGENT_PILOT_ISSUER,
    );
    console.log(
      "Issuer metadata matched the hosted SDK profile. Public signing keys:",
      count,
    );
  } catch (error) {
    // Do not echo response bodies or operator-provided URLs.
    console.error(
      "Issuer check failed.",
      error instanceof ProfileError
        ? error.message
        : "Check the configuration and public documents.",
    );
    process.exitCode = 1;
  }
}
