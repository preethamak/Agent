import { createPublicKey } from "node:crypto";

// A one-time, public proof of possession for a specific local registration.
// Signing a setup message never authorizes an agent or grants site access.
export function bindingBytes(id: string, callback: string, key: string) {
  return Buffer.from(
    JSON.stringify(["agent.local.website.v1", id, callback, key]),
  );
}

function parsePublicKey(value: string) {
  const key = createPublicKey({
    key: Buffer.from(value, "base64url"),
    format: "der",
    type: "spki",
  });
  if (
    key.asymmetricKeyType !== "ec" ||
    key.asymmetricKeyDetails?.namedCurve !== "prime256v1" ||
    key.export({ format: "der", type: "spki" }).toString("base64url") !== value
  )
    throw new Error("Invalid website key");
  return key;
}

export function websiteJwk(value: string) {
  return {
    ...parsePublicKey(value).export({ format: "jwk" }),
    use: "sig",
    alg: "ES256",
  };
}

export async function verifyBinding(
  id: string,
  callback: string,
  proof: unknown,
) {
  if (typeof proof !== "string" || proof.length !== 217) return null;
  const parts = /^site-v1\.([A-Za-z0-9_-]{122})\.([A-Za-z0-9_-]{86})$/.exec(
    proof,
  );
  if (!parts) return null;
  const [, value, signature] = parts;
  try {
    const bytes = Buffer.from(signature!, "base64url");
    if (bytes.toString("base64url") !== signature) return null;
    const key = await crypto.subtle.importKey(
      "spki",
      Buffer.from(value!, "base64url"),
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["verify"],
    );
    if (
      Buffer.from(await crypto.subtle.exportKey("spki", key)).toString(
        "base64url",
      ) !== value
    )
      return null;
    return (await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      bytes,
      bindingBytes(id, callback, value!),
    ))
      ? value!
      : null;
  } catch {
    return null;
  }
}
