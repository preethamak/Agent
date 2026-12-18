import { build } from "rolldown";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// Build Output API v3. All OIDC endpoints keep their original path and query.
const root = fileURLToPath(new URL(".", import.meta.url));
const output = join(root, ".vercel/output");
const fn = join(output, "functions/issuer.func");
await mkdir(fn, { recursive: true });
await build({
  input: join(root, "vercel-handler.mjs"),
  platform: "node",
  external: ["pg-native"],
  output: { file: join(fn, "index.mjs"), format: "esm", keepNames: true },
});
await writeFile(
  join(fn, ".vc-config.json"),
  JSON.stringify({
    runtime: "nodejs24.x",
    handler: "index.mjs",
    launcherType: "Nodejs",
    shouldAddHelpers: false,
  }),
);
await writeFile(
  join(output, "config.json"),
  JSON.stringify({
    version: 3,
    routes: [{ src: "^/.*$", dest: "/issuer" }],
  }),
);
