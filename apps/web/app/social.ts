import { partnerCallback } from "@agent/registry/callback";
import * as oidc from "openid-client";
import { createHash } from "node:crypto";
export const providers = ["google", "github"] as const;
export type Provider = (typeof providers)[number];
export function configured(
  name: string,
  env: Record<string, string | undefined> = process.env,
) {
  if (name !== "google" && name !== "github") return null;
  const prefix = "AGENT_" + name.toUpperCase();
  const id = env[prefix + "_CLIENT_ID"]?.trim(),
    secret = env[prefix + "_CLIENT_SECRET"]?.trim();
  if (!id || !secret || env.AGENT_SOCIAL_LOGIN !== "1") return null;
  return { name: name as Provider, id, secret };
}
type Config = NonNullable<ReturnType<typeof configured>>;
function options(
  config: Config,
  base: string,
  seed: string,
  website: boolean | string,
) {
  if (!/^[a-f0-9]{64}$/.test(seed)) throw new Error("Expired sign-in");
  const google = config.name === "google";
  const callback = base + "/console/auth/" + config.name + "/callback";
  const hash = (label: string) =>
    createHash("sha256")
      .update(
        [
          label,
          callback,
          config.id,
          typeof website === "string"
            ? "visit:" + website
            : website
              ? "website"
              : "agent",
          seed,
        ].join("|"),
      )
      .digest("base64url");
  const client = new oidc.Configuration(
    google
      ? {
          issuer: "https://accounts.google.com",
          authorization_endpoint:
            "https://accounts.google.com/o/oauth2/v2/auth",
          token_endpoint: "https://oauth2.googleapis.com/token",
          jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
          id_token_signing_alg_values_supported: ["RS256"],
        }
      : {
          issuer: "https://github.com",
          authorization_endpoint: "https://github.com/login/oauth/authorize",
          token_endpoint: "https://github.com/login/oauth/access_token",
        },
    config.id,
    config.secret,
    oidc.ClientSecretPost(config.secret),
  );
  client.timeout = 10;
  if (google) oidc.enableNonRepudiationChecks(client);
  return {
    client,
    google,
    callback,
    nonce: hash("nonce"),
    state: hash("state"),
    verifier: hash("pkce"),
  };
}
export async function beginSocial(
  config: Config,
  base: string,
  seed: string,
  website: boolean | string,
) {
  const { client, google, callback, nonce, state, verifier } = options(
    config,
    base,
    seed,
    website,
  );
  return oidc.buildAuthorizationUrl(client, {
    response_type: "code",
    redirect_uri: callback,
    state,
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
    ...(google
      ? { scope: "openid", nonce, prompt: "select_account" }
      : { scope: "" }),
  });
}
export async function finishSocial(
  config: Config,
  base: string,
  seed: string,
  website: boolean | string,
  query: URLSearchParams,
) {
  const { client, google, callback, nonce, state, verifier } = options(
    config,
    base,
    seed,
    website,
  );
  if (
    query.getAll("state").length !== 1 ||
    query.get("state") !== state ||
    query.getAll("code").length !== 1 ||
    query.has("error")
  )
    throw new Error("Invalid callback");
  const url = new URL(callback);
  url.search = query.toString();
  const result = await oidc.authorizationCodeGrant(client, url, {
    expectedState: state,
    pkceCodeVerifier: verifier,
    ...(google ? { expectedNonce: nonce, idTokenExpected: true } : {}),
  });
  if (google) {
    const sub = result.claims()?.sub;
    if (typeof sub !== "string" || !sub || sub.length > 255)
      throw new Error("Invalid identity");
    return sub;
  }
  const user = await oidc.fetchProtectedResource(
    client,
    result.access_token,
    new URL("https://api.github.com/user"),
    "GET",
    undefined,
    new Headers({
      Accept: "application/vnd.github+json",
      "User-Agent": "Agent-ID-console",
    }),
  );
  if (!user.ok) throw new Error("Account unavailable");
  const { id } = (await user.json()) as { id: number };
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid identity");
  return String(id);
}

// A visit is a bare partner hostname, never an external return URL.
export function visitorHost(value: unknown) {
  if (typeof value !== "string") return undefined;
  return partnerCallback("https://" + value + "/auth/agent/callback")?.sector;
}
