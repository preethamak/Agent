"use server";

import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { RegistryError } from "@agent/registry";
import type { KeyChange } from "@agent/registry/passkeys";
import { operators, passkeys } from "../../registry.server";
import { createPasskeyOptions } from "../../passkey-options.server";
import {
  sessionCookie,
  readDigest,
  origin,
  rpID,
  requestAllowed,
} from "../../request.server";

const verification = {
  expectedOrigin: origin,
  expectedRPID: rpID,
  requireUserVerification: true,
};
const failed =
  "We couldn’t verify this passkey. Start again with a passkey for this account.";
async function currentSession() {
  if (!(await requestAllowed())) throw new Error("Invalid origin");
  const session = await readDigest(sessionCookie);
  if (!session) throw new RegistryError("Sign in again to manage passkeys.");
  return session;
}

function failure(e: unknown) {
  return { error: e instanceof RegistryError ? e.message : failed };
}

export async function startChange(operator: string, change: KeyChange) {
  try {
    const session = await currentSession();
    const options = await generateAuthenticationOptions({
      rpID,
      timeout: 120000,
      userVerification: "required",
    });
    options.allowCredentials = await passkeys.begin(
      session,
      operator,
      change,
      options.challenge,
    );
    return { options };
  } catch (e) {
    return failure(e);
  }
}

export async function verifyChange(
  challenge: string,
  response: AuthenticationResponseJSON,
) {
  try {
    const session = await currentSession();
    const attempt = await passkeys.take(session, challenge, "verify");
    if (typeof response?.id !== "string" || response.id.length > 2048)
      return { error: failed };
    const record = await operators.credential(response.id);
    // With allowCredentials an authenticator may omit the user handle.
    // The database still checks ownership and that the proof survives removal.
    const handle = response.response.userHandle;
    if (
      !record ||
      record.operator !== attempt.operator ||
      (handle != null &&
        handle !== Buffer.from(record.operator).toString("base64url"))
    )
      return { error: failed };
    const checked = await verifyAuthenticationResponse({
      ...verification,
      expectedChallenge: attempt.challenge,
      response,
      credential: record.credential,
    });
    if (!checked.verified) return { error: failed };
    const proof = {
      id: response.id,
      previous: record.credential.counter,
      next: checked.authenticationInfo.newCounter,
    };
    if (attempt.remove_handle) {
      await passkeys.confirm(session, attempt, proof, null);
      return { removed: true } as const;
    }
    const owner = await passkeys.list(session);
    if (!owner || owner.operator !== attempt.operator) return { error: failed };
    const options = await createPasskeyOptions(owner.operator, owner.name);
    const exclude = await passkeys.confirm(
      session,
      attempt,
      proof,
      options.challenge,
    );
    if (!exclude) return { error: failed };
    options.excludeCredentials = exclude;
    return { options };
  } catch (e) {
    return failure(e);
  }
}

export async function cancelSetup(challenge: string) {
  const session = await currentSession();
  await passkeys.take(session, challenge, "register");
}

export async function saveBackup(
  challenge: string,
  response: RegistrationResponseJSON,
) {
  try {
    const session = await currentSession();
    const attempt = await passkeys.take(session, challenge, "register");
    const checked = await verifyRegistrationResponse({
      ...verification,
      expectedChallenge: attempt.challenge,
      response,
    });
    if (!checked.verified || !checked.registrationInfo)
      return { error: failed };
    await passkeys.add(session, attempt, checked.registrationInfo.credential);
    return { added: true } as const;
  } catch (e) {
    return failure(e);
  }
}
