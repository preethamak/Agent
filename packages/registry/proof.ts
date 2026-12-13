import { createHash, createPublicKey, verify } from "node:crypto";

export const supportedSites = ["board", "notes"] as const;
export type Enrollment = {
  id: string;
  installation: string;
  agent: string;
  label: string;
  replaces: string | null;
  sites: string[];
  expires: string;
};
export const validId = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
export function fingerprint(pem: string) {
  return createHash("sha256")
    .update(pem)
    .digest("hex")
    .slice(0, 32)
    .match(/.{4}/g)!
    .join(" ");
}
export function proofBytes(request: Enrollment, pem: string) {
  return Buffer.from(
    JSON.stringify([
      "agent.local.enroll.v1",
      request.id,
      request.installation,
      request.agent,
      request.replaces,
      request.sites,
      request.label,
      request.expires,
      pem,
    ]),
  );
}
export function verifyProof(
  request: Enrollment,
  pem: string,
  signature: string,
) {
  if (
    typeof pem !== "string" ||
    pem.length > 140 ||
    !pem.startsWith("-----BEGIN PUBLIC KEY-----\n") ||
    typeof signature !== "string" ||
    !/^[A-Za-z0-9_-]{86}$/.test(signature)
  )
    return false;
  try {
    const key = createPublicKey(pem);
    if (
      key.asymmetricKeyType !== "ed25519" ||
      key.export({ type: "spki", format: "pem" }) !== pem
    )
      return false;
    return verify(
      null,
      proofBytes(request, pem),
      key,
      Buffer.from(signature, "base64url"),
    );
  } catch {
    return false;
  }
}
