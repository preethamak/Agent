import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile, copyFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import pkg from "../packages/identity/package.json" with { type: "json" };

const root = resolve(import.meta.dirname, "..");
const source = join(root, "packages/identity");
const destination = join(root, ".local/sdk");
await mkdir(destination, { recursive: true, mode: 0o700 });
execFileSync(
  "npm",
  [
    "pack",
    "--ignore-scripts",
    "--workspaces=false",
    "--pack-destination",
    destination,
  ],
  { cwd: join(root, "packages/react"), stdio: "inherit" },
);
const stage = await mkdtemp(join(destination, "build-"));
try {
  execFileSync(
    join(root, "node_modules/.bin/tsc"),
    ["-p", source, "--outDir", stage],
    { stdio: "inherit" },
  );
  // Use a clean directory. Never pack the checkout or any development state.
  const manifest = {
    name: pkg.name,
    version: pkg.version,
    private: true,
    type: "module",
    engines: { node: ">=24.15 <25" },
    dependencies: pkg.dependencies,
    exports: Object.fromEntries(
      Object.entries(pkg.exports).map(([name, path]) => [
        name,
        path.replace(/\.ts$/, ".js"),
      ]),
    ),
    bin: {
      "agent-client-setup": "./client-setup.mjs",
      "agent-skills": "./install-skill.mjs",
    },
  };
  await writeFile(
    join(stage, "package.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  await copyFile(join(source, "README.md"), join(stage, "README.md"));
  for (const name of [
    "integrate-agent-login",
    "pair-agent-runtime",
    "sign-in-as-agent",
  ]) {
    const target = join(stage, "skills", name);
    await mkdir(target, { recursive: true });
    await copyFile(
      join(root, ".agents/skills", name, "SKILL.md"),
      join(target, "SKILL.md"),
    );
  }
  execFileSync(
    "npm",
    ["pack", "--ignore-scripts", "--pack-destination", destination],
    { cwd: stage, stdio: "inherit" },
  );
} finally {
  await rm(stage, { recursive: true, force: true });
}
