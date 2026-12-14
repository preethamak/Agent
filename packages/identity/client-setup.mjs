#!/usr/bin/env node
import { createPublicKey, sign } from "node:crypto";
import { bindingBytes } from "@agent/identity/site-key";
import { websiteConfig } from "./development-files.mjs";

try {
  if (process.argv.length !== 4) throw new Error();
  const { id, callback, privateKey } = await websiteConfig(
    process.argv[2],
    process.argv[3],
  );
  const key = createPublicKey(privateKey)
    .export({ type: "spki", format: "der" })
    .toString("base64url");
  const signature = sign("sha256", bindingBytes(id, callback, key), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  console.log("site-v1." + key + "." + signature);
} catch {
  console.error(
    "Use client:setup with the registered client ID and exact local callback. Check the existing website configuration and file permissions.",
  );
  process.exitCode = 1;
}
