#!/usr/bin/env node
import { lstat, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { installSkill, names } from "../packages/identity/project-skill.mjs";

const root = resolve(import.meta.dirname, "..");
const command = (...parts) =>
  parts
    .map((p) =>
      /^[a-zA-Z0-9@._/:-]+$/.test(p)
        ? p
        : "'" + p.replaceAll("'", "'\\''") + "'",
    )
    .join(" ");
const archive = (name) => join(root, ".local/sdk", name);

async function manifest(name) {
  const info = await lstat(name).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (info && (!info.isFile() || info.size > 1024 * 1024))
    throw new Error("Invalid manifest");
  return Boolean(info);
}

async function plan() {
  const pkg = (await manifest("package.json"))
    ? JSON.parse(await readFile("package.json", "utf8"))
    : {};
  const deps = {
    ...pkg.dependencies,
    ...pkg.devDependencies,
    ...pkg.peerDependencies,
  };
  const has = (name) => Object.hasOwn(deps, name);
  const react = has("react") || has("next");
  const servers = [];
  if (
    (await manifest("pyproject.toml")) ||
    (await manifest("requirements.txt")) ||
    (await manifest("manage.py"))
  )
    servers.push("python");
  if (await manifest("pom.xml")) servers.push("java");
  const gradle =
    (await manifest("build.gradle")) || (await manifest("build.gradle.kts"));
  if (gradle)
    console.log(
      "Gradle detected. The current Java quickstart covers Maven only.",
    );
  if (
    ["next", "express", "fastify", "@nestjs/core", "koa", "hono"].some(has) ||
    (pkg.name &&
      !react &&
      !servers.length &&
      !gradle &&
      !pkg.workspaces &&
      pkg.engines?.node)
  )
    servers.push("node");
  if (servers.length > 1)
    console.log(
      "Multiple backends detected. Run from the directory that owns sign-in before choosing one.",
    );
  else if (servers[0] === "java")
    console.log(
      "Java · Maven\nBuild with npm run sdk:servers -- java in the Agent checkout. Add dev.agent:agent-identity:0.1.0 to the website POM.",
    );
  else if (servers[0] === "python")
    console.log(
      "Python · server\n" +
        command(
          "python",
          "-m",
          "pip",
          "install",
          archive("agent_identity-0.1.0-py3-none-any.whl"),
        ),
    );
  else if (servers[0] === "node")
    console.log(
      "Node.js · server\n" +
        command(
          "npm",
          "install",
          "--ignore-scripts",
          archive("agent-identity-0.1.0.tgz"),
        ),
    );
  else
    console.log(
      "No supported server detected. Locate the service that owns /auth/agent/start and the callback.",
    );
  if (react)
    console.log(
      "React · button only\n" +
        command(
          "npm",
          "install",
          "--ignore-scripts",
          archive("agent-react-0.1.0.tgz"),
        ),
    );
  console.log(
    "Registration and server examples:",
    join(root, "docs/website-packages.md"),
  );
}

const args = process.argv.slice(2);
if (
  args.length &&
  (args.length !== 2 ||
    args[0] !== "--install-skill" ||
    !names.includes(args[1]))
) {
  console.error(
    "Usage: node scripts/setup-website.mjs [--install-skill <" +
      names.join("|") +
      ">]",
  );
  process.exitCode = 2;
} else {
  try {
    if (!args.length || args[1] === names[0]) await plan();
    if (args.length) {
      await installSkill(join(root, ".agents/skills"), args[1]);
      console.log("Installed .agents/skills/" + args[1] + "/SKILL.md");
    } else
      console.log(
        "Project unchanged. To add guidance for a coding assistant, run\n" +
          command("node", import.meta.filename, "--install-skill", names[0]),
      );
  } catch (error) {
    console.error(
      error.code === "EEXIST"
        ? "Existing project skill left unchanged."
        : "Cannot prepare setup. Check the project manifests and directory permissions.",
    );
    process.exitCode = 1;
  }
}
