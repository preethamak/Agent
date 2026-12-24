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

const version = identity.version;
if (version !== react.version) throw Error("SDK release versions differ");
const manifest = {
  name: "create-agent-auth",
  version: "0.3.1",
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
  "tests/next-sessions.test.mjs",
  "scripts/setup-website.mjs",
  "scripts/install-next.mjs",
  ...["members", "store", "website", "usage", "outbox", "hooks", "traffic"].map(
    (name) => "scripts/next/" + name + ".mjs",
  ),
  "packages/identity/project-skill.mjs",
  "docs/next.md",
  "docs/issuer-cutover.md",
  "docs/website-packages.md",
  ...names.map((name) => ".agents/skills/" + name + "/SKILL.md"),
  ...["identity", "react"].map(
    (name) => ".local/sdk/agent-" + name + "-" + version + ".tgz",
  ),
];
const connectorFiles = [
  "docs/mcp-package.md",
  "scripts/setup-python.sh",
  ...[
    "provider",
    "enrollment",
    "server",
    "runtime",
    "workspace",
    "verify_website",
    "reference_apps",
  ].map((name) => "packages/python-runtime/" + name + ".py"),
  "packages/python-runtime/requirements-linux-py314.lock",
  ...names.map((name) => ".agents/skills/" + name + "/SKILL.md"),
];
async function pack(metadata, contents) {
  const stage = await mkdtemp(join(archives, "release-"));
  try {
    for (const name of contents) {
      const target = join(stage, name);
      await mkdir(dirname(target), { recursive: true });
      // Keep bundled guides local. Resolve checkout-only examples at the reviewed revision.
      if (metadata.bin && name.startsWith("docs/")) {
        const guide = await readFile(join(root, name), "utf8");
        const pinned =
          "https://github.com/preethamak/Agent/blob/100e3f1e6b4150a0c304da6896a6c78a554038bb/";
        const linked = guide.replace(/\]\(([^)]+)\)/g, (link, dest) => {
          if (/^(?:#|https?:)/.test(dest)) return link;
          const path = new URL(
            dest,
            "https://source.invalid/docs/",
          ).pathname.slice(1);
          return contents.includes(path) ? link : "](" + pinned + path + ")";
        });
        await writeFile(target, linked);
        continue;
      }
      await copyFile(join(root, name), target);
    }
    if (metadata.bin)
      await chmod(join(stage, metadata.bin["create-agent-auth"]), 0o755);
    await writeFile(
      join(stage, "package.json"),
      JSON.stringify(metadata, null, 2) + "\n",
    );
    const [result] = JSON.parse(
      execFileSync(
        "npm",
        ["pack", "--json", "--ignore-scripts", "--workspaces=false"],
        { cwd: stage, encoding: "utf8" },
      ),
    );
    const expected = new Set([...contents, "package.json"]);
    if (
      result.files.length !== expected.size ||
      result.files.some(({ path }) => !expected.has(path))
    )
      throw Error("Unexpected release package contents");
    const archive = join(archives, result.filename);
    await rename(join(stage, result.filename), archive);
    const checksum = createHash("sha256")
      .update(await readFile(archive))
      .digest("hex");
    await writeFile(
      archive + ".sha256",
      checksum + "  " + result.filename + "\n",
    );
    console.log("Archive ready", result.filename, checksum);
    return result.filename;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
const installer = await pack(manifest, files);
const connector = await pack(
  {
    name: "agent-mcp",
    version: "0.2.0",
    private: true,
    description: "Agent ID standalone Python connector for MCP hosts",
  },
  connectorFiles,
);
if (process.argv[2] === "--web") {
  // Only these public deliverables belong on the download page.
  const out = join(root, "apps/web/public/downloads");
  await mkdir(out, { recursive: true });
  const sums = [];
  for (const file of [
    installer,
    connector,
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
