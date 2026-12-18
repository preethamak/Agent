// Compose with the existing Cloudflare deployment, preserving other bindings.
// The target must be a new path in a private temporary directory outside Git.
import { writeFile } from "node:fs/promises";
import { settings } from "./doppler.mjs";
const [stage, target] = process.argv.slice(2);
if (!target || !["production","staging"].includes(stage)) {
  throw new Error("Usage: worker-bindings.mjs staging|production <new-private-file>");
}
const data = await settings(process.env, stage);
await writeFile(target, JSON.stringify(data), { mode: 0o600, flag: "wx" });
