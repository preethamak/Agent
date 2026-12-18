import "server-only";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { rpID } from "./request.server";

export function createPasskeyOptions(id: string, name: string) {
  return generateRegistrationOptions({
    rpName: "Agent Console",
    rpID,
    userID: new TextEncoder().encode(id),
    userName: name + " · " + id.slice(0, 8),
    userDisplayName: name,
    attestationType: "none",
    timeout: 120000,
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
  });
}
