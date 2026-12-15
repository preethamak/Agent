import { generateKeyPairSync, randomBytes } from "node:crypto";
import { lstat, open, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve, basename } from "node:path";
import { rotationMs } from "../apps/issuer/signing.mjs";

// One-time bootstrap. Never rotate the storage key as part of signing rotation.
if (process.argv.length !== 3 || !isAbsolute(process.argv[2]))
  throw new Error(
    "Supply an absolute path in a private directory outside the checkout",
  );
const input = resolve(process.argv[2]);
const file = join(await realpath(dirname(input)), basename(input));
const parent = await lstat(dirname(file));
if (
  !parent.isDirectory() ||
  parent.uid !== process.getuid() ||
  (parent.mode & 0o077) !== 0 ||
  file.startsWith(join(await realpath(process.cwd()), "/"))
)
  throw new Error("Use an owner-only directory outside the checkout");
const now = Date.now();
const schedule = [0, 1, 2].map((i) => ({
  at: now + i * rotationMs,
  pem: generateKeyPairSync("rsa", { modulusLength: 3072 }).privateKey.export({
    format: "pem",
    type: "pkcs8",
  }),
}));
const document = JSON.stringify({
  STORAGE_KEY: randomBytes(32).toString("base64url"),
  SIGNING_SCHEDULE: JSON.stringify(schedule),
});
const handle = await open(file, "wx", 0o600);
try {
  await handle.writeFile(document);
  await handle.sync();
} finally {
  await handle.close();
}
console.log(
  "Created private issuer configuration. Store an encrypted backup before first use.",
);
