import { ExternalSigningKey } from "oidc-provider";
import { createHash, createPublicKey, sign } from "node:crypto";
import { promisify } from "node:util";

export const idTokenSeconds = 120;
export const rotationMs = 30 * 24 * 60 * 60 * 1000;
export const overlapMs = 10 * 60 * 1000;

const signAsync = promisify(sign);

// The provider receives public material and a signing operation. A remote
// signer can implement the same operation without exporting its private key.
export class IssuerKey extends ExternalSigningKey {
  #public;
  #sign;

  constructor(publicKey, signBytes) {
    super();
    if (
      publicKey.type !== "public" ||
      publicKey.asymmetricKeyType !== "rsa" ||
      publicKey.asymmetricKeyDetails.modulusLength < 3072
    )
      throw new Error("Expected an RSA public key of at least 3072 bits");
    this.#public = publicKey;
    this.#sign = signBytes;
    this.alg = "RS256";
    // Preserve the identifier published by the original development issuer.
    this.kid = createHash("sha256")
      .update(publicKey.export({ type: "spki", format: "der" }))
      .digest("base64url");
  }

  keyObject() {
    return this.#public;
  }

  async sign(bytes) {
    if (!this.#sign) throw new Error("Verification-only issuer key");
    return this.#sign(bytes);
  }
}

// oidc-provider selects the first matching signing key. The staged and
// retiring entries can only expose public parameters through discovery.
export function signingKeys(current, next, previous) {
  const keys = [
    new IssuerKey(createPublicKey(current), (bytes) =>
      signAsync("sha256", bytes, current),
    ),
    ...(next ? [new IssuerKey(createPublicKey(next))] : []),
  ];
  if (previous) keys.push(new IssuerKey(previous));
  if (new Set(keys.map((key) => key.kid)).size !== keys.length)
    throw new Error("Duplicate issuer key");
  return keys;
}
