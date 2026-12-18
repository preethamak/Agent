import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import {
  GetPublicKeyCommand,
  KMSClient,
  SignCommand,
} from "@aws-sdk/client-kms";
import { IssuerKey, overlapMs } from "./signing.mjs";

const algorithm = "RSASSA_PKCS1_V1_5_SHA_256";
const keyArn =
  /^arn:aws:kms:([a-z]{2}-[a-z]+-\d):([0-9]{12}):key\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export function parsePlan(source, now) {
  const entries = JSON.parse(source);
  if (!Array.isArray(entries) || entries.length < 2 || entries.length > 8)
    throw new Error("Expected a bounded key schedule");
  const arns = new Set(),
    ids = new Set();
  let region, account, last;
  const keys = entries.map((entry) => {
    const { arn, kid, activateAt } = entry;
    const match = typeof arn === "string" && keyArn.exec(arn);
    const at = Date.parse(activateAt);
    if (
      !match ||
      typeof kid !== "string" ||
      !/^[\w-]{43}$/.test(kid) ||
      Object.keys(entry).length !== 3 ||
      !Number.isFinite(at) ||
      new Date(at).toISOString() !== activateAt ||
      (last !== undefined && at - last <= overlapMs) ||
      arns.has(arn) ||
      ids.has(kid)
    )
      throw new Error("Invalid key schedule");
    region ??= match[1];
    account ??= match[2];
    if (region !== match[1] || account !== match[2])
      throw new Error("Use one KMS region and account");
    arns.add(arn);
    ids.add(kid);
    last = at;
    return { arn, kid, at };
  });
  if (keys[0].at > now) throw new Error("No active issuer key");
  return { region, keys };
}

// Keep the KMS endpoint independent of browser input and endpoint overrides.
// The offline harness supplies only a transport and synthetic credentials.
export function regionalClient(region, { credentials, requestHandler } = {}) {
  return new KMSClient({
    region,
    endpoint: "https://kms." + region + ".amazonaws.com",
    maxAttempts: 2,
    credentials,
    requestHandler: requestHandler ?? {
      connectionTimeout: 1500,
      requestTimeout: 4000,
    },
  });
}

const send = (client, command) =>
  client.send(command, { abortSignal: AbortSignal.timeout(5000) });

async function publicMaterial(client, entry) {
  const result = await send(
    client,
    new GetPublicKeyCommand({ KeyId: entry.arn }),
  );
  if (
    result.KeyId !== entry.arn ||
    result.KeyUsage !== "SIGN_VERIFY" ||
    !["RSA_3072", "RSA_4096"].includes(result.KeySpec) ||
    !Array.isArray(result.SigningAlgorithms) ||
    !result.SigningAlgorithms.includes(algorithm)
  )
    throw new Error("Unsupported KMS signing key");
  const publicKey = createPublicKey({
    key: Buffer.from(result.PublicKey),
    type: "spki",
    format: "der",
  });
  const key = new IssuerKey(publicKey);
  if (
    key.kid !== entry.kid ||
    result.KeySpec !== "RSA_" + publicKey.asymmetricKeyDetails.modulusLength
  )
    throw new Error("Unexpected KMS public key");
  return { ...entry, publicKey };
}

async function signDigest(client, active, bytes) {
  try {
    const result = await send(
      client,
      new SignCommand({
        KeyId: active.arn,
        Message: createHash("sha256").update(bytes).digest(),
        MessageType: "DIGEST",
        SigningAlgorithm: algorithm,
      }),
    );
    if (
      result.KeyId === active.arn &&
      result.SigningAlgorithm === algorithm &&
      result.Signature instanceof Uint8Array &&
      verify("sha256", bytes, active.publicKey, result.Signature)
    )
      return Buffer.from(result.Signature);
  } catch {
    // Avoid exposing transport diagnostics or signing input to the OIDC client.
  }
  throw new Error("Issuer signing unavailable");
}

// Load the bounded plan once. After startup, publication and retirement are
// local operations, so discovery can remain available during a signer outage.
export async function prepareKms(plan, client, now = Date.now) {
  const started = now();
  // Once overlap ends an operator may disable the old KMS key. Do not
  // require it to be accessible in order to restart a healthy issuer.
  const required = plan.keys.filter((_, index, keys) => {
    const successor = keys[index + 1];
    return !successor || started < successor.at + overlapMs;
  });
  const versions = await Promise.all(
    required.map((key) => publicMaterial(client, key)),
  );
  let latestActivation = -Infinity;
  function snapshot() {
    const time = now();
    const index = versions.findLastIndex((key) => key.at <= time);
    const active = versions[index],
      next = versions[index + 1];
    if (!active || active.at < latestActivation)
      throw new Error("No active issuer key");
    latestActivation = active.at;
    const keys = [
      new IssuerKey(active.publicKey, (bytes) => {
        // An in-flight request can still hold a previous provider instance.
        const current = now();
        if (
          active.at !== latestActivation ||
          current < active.at ||
          (next && current >= next.at)
        )
          throw new Error("Issuer signing unavailable");
        return signDigest(client, active, bytes);
      }),
    ];
    let due = next?.at ?? Infinity;
    if (next) keys.push(new IssuerKey(next.publicKey));
    if (index > 0 && time < active.at + overlapMs) {
      keys.push(new IssuerKey(versions[index - 1].publicKey));
      due = active.at + overlapMs;
    }
    return { keys, due };
  }
  // A successful metadata lookup alone does not prove signing permission.
  await snapshot().keys[0].sign(randomBytes(32));
  return snapshot;
}
