import { developmentCallback, developmentIssuer } from "./development.ts";
import * as oidc from "openid-client";

export type ClientOptions = {
  issuer: string;
  id: string;
  callback: string;
  testOnly?: boolean;
} & (
  | { privateKey: oidc.CryptoKey | oidc.PrivateKey; secret?: never }
  | { secret: string; privateKey?: never }
);

export interface AgentTransaction {
  verifier: string;
  state: string;
  nonce: string;
  expires: number;
}

export interface AgentIdentity {
  issuer: string;
  subject: string;
}

export interface AgentClient {
  start(): Promise<{ location: string; transaction: AgentTransaction }>;
  finish(current: URL, tx: AgentTransaction): Promise<AgentIdentity>;
}

// Loopback HTTP is permitted only for the isolated test issuer.
export async function connect({
  issuer,
  id,
  secret,
  privateKey,
  callback,
  testOnly = false,
}: ClientOptions): Promise<AgentClient> {
  const url = new URL(issuer);
  if (
    !testOnly &&
    (url.protocol !== "https:" || new URL(callback).protocol !== "https:")
  )
    throw new Error("HTTPS required");
  if (
    testOnly &&
    (issuer !== developmentIssuer ||
      (!(
        /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) &&
        developmentCallback(callback)
      ) &&
        ![
          "http://127.0.0.2:4311/callback",
          "http://127.0.0.3:4312/callback",
        ].includes(callback)))
  )
    throw new Error("Unknown test location");
  if (Boolean(secret) === Boolean(privateKey))
    throw new Error("Choose one client authentication method");
  const config = await oidc.discovery(
    url,
    id,
    privateKey
      ? {
          token_endpoint_auth_method: "private_key_jwt",
          token_endpoint_auth_signing_alg: "ES256",
        }
      : secret,
    privateKey ? oidc.PrivateKeyJwt(privateKey) : oidc.ClientSecretPost(secret),
    { execute: testOnly ? [oidc.allowInsecureRequests] : [] },
  );
  oidc.enableNonRepudiationChecks(config);
  return {
    async start() {
      const verifier = oidc.randomPKCECodeVerifier();
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      const location = oidc.buildAuthorizationUrl(config, {
        redirect_uri: callback,
        scope: "openid",
        response_type: "code",
        state,
        nonce,
        prompt: "login",
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
      });
      return {
        location: location.href,
        transaction: { verifier, state, nonce, expires: Date.now() + 120000 },
      };
    },
    async finish(current, tx) {
      if (
        !tx ||
        !Number.isSafeInteger(tx.expires) ||
        ![tx.verifier, tx.state, tx.nonce].every(
          (value) => typeof value === "string" && value.length > 0,
        ) ||
        Date.now() >= tx.expires ||
        current.origin + current.pathname !== callback
      )
        throw new Error("Invalid transaction");
      const result = await oidc.authorizationCodeGrant(config, current, {
        pkceCodeVerifier: tx.verifier,
        expectedState: tx.state,
        expectedNonce: tx.nonce,
        idTokenExpected: true,
      });
      const claims = result.claims();
      if (
        !claims ||
        claims.iss !== issuer ||
        claims.aud !== id ||
        claims.actor_type !== "agent" ||
        typeof claims.sub !== "string" ||
        !claims.sub
      )
        throw new Error("Invalid agent identity");
      return { issuer, subject: claims.sub };
    },
  };
}
