"use server";
import { configured } from "./social";
import { randomUUID } from "node:crypto";
import {
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { headers } from "next/headers";
import { inviteRequired, disposablePilot } from "./platform.server";
import { allowSignupAttempt, validPilotInvite } from "./pilot-invite";
import { RegistryError } from "@agent/registry";
import { operators } from "./registry.server";
import { createPasskeyOptions } from "./passkey-options.server";
import {
  signupCookie,
  challengeCookie,
  sessionCookie,
  readDigest,
  setCookie,
  origin,
  rpID,
  digest,
  token,
  requestAllowed,
} from "./request.server";

const error =
  "We couldn't verify this passkey. Try again using the device where you saved it.";
async function start(
  challenge: string,
  id: string | null,
  name: string | null,
  legacy: string | null,
  signup?: string,
  invited = false,
) {
  const value = token();
  await operators.begin(
    signup
      ? digest((invited ? "invited:" : "") + digest(value) + signup)
      : digest(value),
    {
      challenge,
      new_operator: id,
      display_name: name,
      legacy_hash: legacy,
    },
  );
  await setCookie(challengeCookie, value, 180);
}
export async function registrationOptions(
  displayName: string,
  transfer: boolean,
  invite?: string,
  provider?: string,
) {
  if (!(await requestAllowed())) throw new Error("Invalid request");
  if (disposablePilot && transfer)
    return { error: "Beta accounts cannot import a development workspace." };
  if (disposablePilot && !inviteRequired) {
    const requestHeaders = await headers();
    const network =
      requestHeaders.get("x-real-ip") ??
      requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "unknown";
    if (!allowSignupAttempt(network))
      return {
        error:
          "Too many signup attempts. Please wait one minute and try again.",
      };
  }
  const signup = provider ? await readDigest(signupCookie) : null;
  const invited = !!(
    inviteRequired &&
    provider === "google" &&
    signup &&
    configured("google") &&
    (await operators.googleInvitation(signup))?.invited
  );
  if (
    inviteRequired &&
    !invited &&
    !validPilotInvite(invite, process.env.AGENT_PILOT_INVITE_HASH)
  )
    return {
      error: "This disposable beta requires a valid operator invitation.",
    };
  if (typeof displayName !== "string")
    return { error: "Enter a display name." };
  const name = displayName.normalize("NFC").trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()'-]{0,47}$/u.test(name))
    return {
      error: "Start with a letter or number and use up to 48 characters.",
    };
  const legacy = transfer === true ? await readDigest("agent_workspace") : null;
  if (transfer && (!legacy || !(await operators.legacyCount(legacy))))
    return { error: "Refresh the page to check this workspace." };
  if (
    provider &&
    (typeof provider !== "string" ||
      !configured(provider) ||
      !signup ||
      transfer ||
      (await operators.pendingProvider(signup)) !== provider)
  )
    return { error: "Provider sign-in expired. Start again." };
  const id = randomUUID();
  const options = await createPasskeyOptions(id, name);
  await start(
    options.challenge,
    id,
    name,
    legacy,
    signup ?? undefined,
    invited,
  );
  return { options };
}
export async function authenticationOptions() {
  if (!(await requestAllowed())) throw new Error("Invalid request");
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    timeout: 120000,
  });
  await start(options.challenge, null, null, null);
  return options;
}
export async function finish(
  response: RegistrationResponseJSON | AuthenticationResponseJSON,
) {
  if (!(await requestAllowed())) return { error };
  const id = await readDigest(challengeCookie);
  if (!id) return { error: "This request expired. Start again." };
  const signup = await readDigest(signupCookie);
  const normal = signup ? await operators.consume(digest(id + signup)) : null;
  const invited =
    signup && !normal && disposablePilot
      ? await operators.consume(digest("invited:" + id + signup))
      : null;
  const linked = normal ?? invited;
  if (
    linked &&
    signup &&
    !configured((await operators.pendingProvider(signup)) ?? "")
  )
    return { error };
  const attempt = linked ?? (await operators.consume(id));
  await setCookie(challengeCookie, "", 0);
  if (!attempt) return { error: "This request expired. Start again." };
  const session = token();
  const options = {
    expectedChallenge: attempt.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  };
  try {
    if (attempt.new_operator && attempt.display_name) {
      if (
        attempt.legacy_hash &&
        attempt.legacy_hash !== (await readDigest("agent_workspace"))
      )
        return { error };
      const verified = await verifyRegistrationResponse({
        ...options,
        response: response as RegistrationResponseJSON,
      });
      if (!verified.verified || !verified.registrationInfo) return { error };
      await operators.register(
        attempt.new_operator,
        attempt.display_name,
        attempt.legacy_hash,
        verified.registrationInfo.credential,
        digest(session),
        linked && signup ? signup : undefined,
        !!invited,
      );
      if (attempt.legacy_hash) await setCookie("agent_workspace", "", 0);
    } else {
      const assertion = response as AuthenticationResponseJSON;
      if (typeof assertion.id !== "string" || assertion.id.length > 2048)
        return { error };
      const record = await operators.credential(assertion.id);
      if (
        !record ||
        assertion.response.userHandle !==
          Buffer.from(record.operator).toString("base64url")
      )
        return { error };
      const checked = await verifyAuthenticationResponse({
        ...options,
        response: assertion,
        credential: record.credential,
      });
      if (!checked.verified) return { error };
      await operators.signedIn(
        assertion.id,
        record.credential.counter,
        checked.authenticationInfo.newCounter,
        digest(session),
      );
    }
  } catch {
    return { error };
  }
  await setCookie(signupCookie, "", 0);
  const old = await readDigest(sessionCookie);
  if (old) await operators.signOut(old);
  await setCookie(sessionCookie, session, 12 * 3600);
  return { success: true };
}
export async function signOut() {
  if (!(await requestAllowed())) throw new Error("Invalid request");
  const session = await readDigest(sessionCookie);
  if (session) await operators.signOut(session);
  await setCookie(sessionCookie, "", 0);
  await setCookie(challengeCookie, "", 0);
}
export async function changeTeam(
  workspace: string,
  action: "switch" | "add" | "remove",
  target: string,
) {
  const session = await readDigest(sessionCookie);
  if (!session || !(await requestAllowed()))
    return { error: "Sign in again to manage this workspace." };
  if (
    typeof target !== "string" ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target)
  )
    return { error: "Enter the complete operator ID." };
  try {
    await operators.manage(session, workspace, action, target);
    return { success: true };
  } catch (e) {
    return {
      error:
        e instanceof RegistryError
          ? e.message
          : "Refresh the page and try again.",
    };
  }
}
