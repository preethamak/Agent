import { constants } from "node:fs";
import { open, mkdir, lstat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createPrivateKey, generateKeyPairSync } from "node:crypto";
import {
  developmentCallback,
  partnerCallback,
} from "@agent/identity/development";

export const testing = process.env.AGENT_TEST_DB === "1";
export const home = testing
  ? resolve(process.env.AGENT_TEST_HOME)
  : resolve(".local");

// Local development only. Never overwrite a lost or unreadable installation.
export async function localFile(
  directory,
  filename,
  initialize,
  maxBytes = 8192,
) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const dir = await lstat(directory);
  if (!dir.isDirectory() || dir.uid !== process.getuid() || dir.mode & 0o077)
    throw new Error("Private directory required");
  const path = join(directory, filename);
  if (initialize) {
    const file = await open(path, "wx", 0o600).catch((error) => {
      if (error.code !== "EEXIST") throw error;
    });
    if (file) {
      try {
        await file.writeFile(initialize());
        await file.sync();
      } finally {
        await file.close();
      }
    }
  }
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = await file.stat();
    if (
      !info.isFile() ||
      info.uid !== process.getuid() ||
      info.mode & 0o077 ||
      info.size > maxBytes
    )
      throw new Error("Private file required");
    return await file.readFile("utf8");
  } finally {
    await file.close();
  }
}

export async function websiteConfig(id, callback) {
  if (
    typeof id !== "string" ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
    (callback !== undefined &&
      !developmentCallback(callback) &&
      !partnerCallback(callback))
  )
    throw new Error("Invalid registration");
  const contents = await localFile(
    join(home, "websites", id),
    "client.json",
    callback === undefined
      ? undefined
      : () => {
          const { privateKey } = generateKeyPairSync("ec", {
            namedCurve: "prime256v1",
          });
          return JSON.stringify({
            id,
            callback,
            pem: privateKey.export({ type: "pkcs8", format: "pem" }),
          });
        },
  );
  const stored = JSON.parse(contents);
  if (
    stored.id !== id ||
    (!developmentCallback(stored.callback) &&
      !partnerCallback(stored.callback)) ||
    (callback !== undefined && callback !== stored.callback)
  )
    throw new Error("Registration mismatch");
  const privateKey = createPrivateKey(stored.pem);
  if (privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1")
    throw new Error("Invalid website key");
  return { id, callback: stored.callback, privateKey };
}
