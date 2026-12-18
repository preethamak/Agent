import { randomUUID } from "node:crypto";
import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";

export async function beginPasskey(rpID, { mode, name }) {
  const base = { rpID, userVerification: "required", timeout: 90000 };
  if (mode === "login") {
    const options = await generateAuthenticationOptions(base);
    return { options, attempt: { mode, challenge: options.challenge } };
  }
  if (mode !== "create" || typeof name !== "string") return null;
  const label = name.normalize("NFC").trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]{0,47}$/u.test(label)) return null;
  const id = randomUUID();
  const options = await generateRegistrationOptions({
    rpName: "Margin",
    rpID,
    userID: Buffer.from(id),
    userName: label + " · " + id.slice(0, 8),
    userDisplayName: label,
    timeout: 90000,
    attestationType: "none",
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
  });
  return {
    options,
    attempt: { mode, id, name: label, challenge: options.challenge },
  };
}

export async function finishPasskey(shelf, origin, attempt, response) {
  if (!attempt || typeof response?.id !== "string" || response.id.length > 2048)
    return null;
  const checks = {
    response,
    expectedChallenge: attempt.challenge,
    expectedOrigin: origin,
    expectedRPID: new URL(origin).hostname,
    requireUserVerification: true,
  };
  if (attempt.mode === "create") {
    const result = await verifyRegistrationResponse(checks);
    if (!result.verified || !result.registrationInfo) return null;
    return shelf.createHuman(
      attempt.id,
      attempt.name,
      result.registrationInfo.credential,
    );
  }
  if (attempt.mode !== "login") return null;
  const saved = shelf.humanCredential(response.id);
  if (
    !saved ||
    response.response.userHandle !== Buffer.from(saved.id).toString("base64url")
  )
    return null;
  const result = await verifyAuthenticationResponse({
    ...checks,
    credential: {
      id: response.id,
      publicKey: saved.public_key,
      counter: saved.counter,
    },
  });
  if (!result.verified) return null;
  return shelf.authenticate(
    saved.id,
    saved.counter,
    result.authenticationInfo.newCounter,
  );
}
