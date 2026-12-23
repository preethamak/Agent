import { execFileSync } from "node:child_process";
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { names } from "../packages/identity/project-skill.mjs";
import web from "../apps/web/package.json" with { type: "json" };
import identity from "../packages/identity/package.json" with { type: "json" };
import react from "../packages/react/package.json" with { type: "json" };

const root = resolve(import.meta.dirname, "..");
const archives = join(root, ".local/sdk");
const stage = await mkdtemp(join(archives, "installer-"));
const version = identity.version;
if (version !== react.version) throw Error("SDK release versions differ");
const manifest = {
  name: "create-agent-auth",
  version: "0.2.0",
  private: true,
  type: "module",
  description:
    "Install the Agent ID beta in an existing Next.js App Router project",
  engines: { node: ">=24.15 <25" },
  bin: { "create-agent-auth": "scripts/setup-website.mjs" },
  dependencies: { typescript: web.devDependencies.typescript },
};
// Never pack the checkout, the build environment or the entire archive folder.
const files = [
  "scripts/setup-website.mjs",
  "scripts/install-next.mjs",
  ...["members", "store", "website", "usage", "outbox", "hooks"].map(
    (name) => "scripts/next/" + name + ".mjs",
  ),
  "packages/identity/project-skill.mjs",
  "docs/next.md",
  "docs/website-packages.md",
  ...names.map((name) => ".agents/skills/" + name + "/SKILL.md"),
  ...["identity", "react"].map(
    (name) => ".local/sdk/agent-" + name + "-" + version + ".tgz",
  ),
];
try {
  for (const name of files) {
    const target = join(stage, name);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(root, name), target);
  }
  await chmod(join(stage, manifest.bin["create-agent-auth"]), 0o755);
  await writeFile(
    join(stage, "package.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  const [result] = JSON.parse(
    execFileSync(
      "npm",
      ["pack", "--json", "--ignore-scripts", "--workspaces=false"],
      { cwd: stage, encoding: "utf8" },
    ),
  );
  const expected = new Set([...files, "package.json"]);
  if (
    result.files.length !== expected.size ||
    result.files.some(({ path }) => !expected.has(path))
  )
    throw Error("Unexpected installer package contents");
  const archive = join(archives, result.filename);
  await rename(join(stage, result.filename), archive);
  const checksum = createHash("sha256")
    .update(await readFile(archive))
    .digest("hex");
  await writeFile(
    archive + ".sha256",
    checksum + "  " + result.filename + "\n",
  );
  if (process.argv[2] === "--web") {
    // Only these public deliverables belong on the download page.
    const out = join(root, "apps/web/public/downloads");
    await mkdir(out, { recursive: true });
    const sums = [];
    for (const file of [
      result.filename,
      "agent-identity-" + version + ".tgz",
      "agent-react-" + version + ".tgz",
    ]) {
      const contents = await readFile(join(archives, file));
      await writeFile(join(out, file), contents);
      sums.push(
        createHash("sha256").update(contents).digest("hex") + "  " + file,
      );
    }
    await writeFile(join(out, "SHA256SUMS.txt"), sums.join("\n") + "\n");
  }
  console.log("Installer ready", result.filename, checksum);
} finally {
  await rm(stage, { recursive: true, force: true });
}
