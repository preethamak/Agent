import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  generateKeyPair,
  hkdfSync,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { localFile } from "../../packages/identity/development-files.mjs";
import { signingKeys, rotationMs, overlapMs } from "./signing.mjs";

const generate = promisify(generateKeyPair);
const filename = "schedule";
const maxBytes = 16384;

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return false;
  }
}

export async function issuerStorageKey(directory) {
  const initialize = (await exists(directory))
    ? undefined
    : () => randomBytes(32).toString("base64url");
  const encoded = await localFile(directory, "state.key", initialize);
  const secret = Buffer.from(encoded, "base64url");
  if (secret.length !== 32 || secret.toString("base64url") !== encoded)
    throw new Error("Invalid issuer storage key");
  return secret;
}

async function newKey() {
  const { privateKey } = await generate("rsa", { modulusLength: 3072 });
  return privateKey.export({ type: "pkcs8", format: "pem" });
}

async function firstKey(directory) {
  try {
    return await localFile(directory, "development.pem");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return newKey();
  }
}

// Keep both generations in one authenticated snapshot. A partial write must
// never leave a signing key and its publication schedule out of step.
function seal(secret, state) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, iv);
  const data = cipher.update(JSON.stringify(state), "utf8");
  return Buffer.concat([
    iv,
    data,
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}

function unseal(secret, encoded) {
  const data = Buffer.from(encoded, "base64url");
  if (data.length < 29 || data.toString("base64url") !== encoded)
    throw new Error("Invalid issuer schedule");
  const cipher = createDecipheriv("aes-256-gcm", secret, data.subarray(0, 12));
  cipher.setAuthTag(data.subarray(-16));
  return JSON.parse(
    Buffer.concat([
      cipher.update(data.subarray(12, -16)),
      cipher.final(),
    ]).toString("utf8"),
  );
}

async function replace(directory, encoded) {
  if (encoded.length > maxBytes) throw new Error("Issuer schedule too large");
  const temporary = join(directory, randomUUID());
  const file = await open(temporary, "wx", 0o600);
  try {
    try {
      await file.writeFile(encoded);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, join(directory, filename));
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
  const dir = await open(directory, "r");
  try {
    await dir.sync();
  } finally {
    await dir.close();
  }
}

function snapshot(state) {
  const { current, next, previous, since } = state;
  if (!Number.isSafeInteger(since) || since < 0)
    throw new Error("Invalid activation time");
  const keys = signingKeys(
    createPrivateKey(current),
    createPrivateKey(next),
    previous === null ? null : createPublicKey(previous),
  );
  return { keys, due: since + (previous === null ? rotationMs : overlapMs) };
}

// Call under the registry's transaction lock. The directory distinguishes
// first use from a missing snapshot. Never silently replace an unreadable key.
export async function loadSchedule(directory, secret, now) {
  if (secret.length !== 32 || !Number.isSafeInteger(now) || now < 0)
    throw new Error("Invalid issuer configuration");
  const encryptionKey = hkdfSync(
    "sha256",
    secret,
    "agent-issuer-v1",
    "signing-schedule-v1",
    32,
  );
  const folder = join(directory, "rotation");
  // A separate marker prevents a missing rotation directory from silently
  // reactivating a legacy PEM after a partial restore.
  const marker = join(directory, "rotation.initialized");
  if (!(await exists(folder))) {
    if (await exists(marker)) throw new Error("Missing issuer schedule");
    const state = {
      current: await firstKey(directory),
      next: await newKey(),
      since: now,
      previous: null,
    };
    const initial = snapshot(state);
    const initialized = await open(marker, "wx", 0o600);
    await initialized.close();
    await mkdir(folder, { mode: 0o700 });
    await replace(folder, seal(encryptionKey, state));
    return initial;
  }
  if (!(await exists(marker))) throw new Error("Incomplete issuer directory");
  const encoded = await localFile(folder, filename, undefined, maxBytes);
  let state = unseal(encryptionKey, encoded);
  const before = snapshot(state);
  if (now < before.due) return before;
  if (now >= state.since + rotationMs) {
    // Even after a long outage, switch just once. Start overlap at the
    // actual changeover and stage a fresh successor for the next period.
    state = {
      current: state.next,
      next: await newKey(),
      previous: before.keys[0]
        .keyObject()
        .export({ type: "spki", format: "pem" }),
      since: now,
    };
  } else {
    state.previous = null;
  }
  const after = snapshot(state);
  await replace(folder, seal(encryptionKey, state));
  return after;
}
