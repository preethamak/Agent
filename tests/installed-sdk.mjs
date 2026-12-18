import { execFile } from "node:child_process";
import { copyFile, mkdir, realpath, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import pkg from "../packages/identity/package.json" with { type: "json" };

const run = promisify(execFile);

export async function installPackage(directory, includeUI = false) {
  await mkdir(directory, { mode: 0o700 });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify({
      name: "website-consumer",
      private: true,
      type: "module",
      engines: { node: ">=24.15 <25" },
    }),
  );
  const archive = resolve(".local/sdk/agent-identity-" + pkg.version + ".tgz");
  // Run the documented read-only guide from the consumer. Never execute its
  // stdout as shell code, even when the checkout path contains special characters.
  const setupStarted = performance.now();
  const { stdout } = await run(
    process.execPath,
    [resolve("scripts/setup-website.mjs")],
    { cwd: directory, timeout: 5000 },
  );
  if (!stdout.includes("Node.js · server") || !stdout.includes(archive))
    throw new Error(
      "The website guide did not recommend the installed server SDK",
    );
  await run(
    "npm",
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--prefer-offline",
      archive,
      ...(includeUI
        ? [
            resolve(".local/sdk/agent-react-0.1.0.tgz"),
            "react@19.3.1",
            "react-dom@19.3.1",
            "@types/react@19.3.3",
          ]
        : []),
    ],
    { cwd: directory, timeout: 45000 },
  );
  const installed = join(directory, "node_modules/@agent/identity");
  if ((await realpath(installed)) !== installed)
    throw new Error("Expected a standalone SDK installation");
  return setupStarted;
}

export async function installWebsite(directory) {
  const setupStarted = await installPackage(directory, true);
  for (const dir of ["scripts", "examples"]) await mkdir(join(directory, dir));
  for (const name of [
    "scripts/listen-local.mjs",
    "examples/journal.mjs",
    "examples/installed-journal.mjs",
  ])
    await copyFile(resolve(name), join(directory, name));
  await copyFile(
    resolve("tests/consumers/native.mjs"),
    join(directory, "examples/native.mjs"),
  );
  await copyFile(
    resolve("tests/consumers/pilot-env.mjs"),
    join(directory, "examples/pilot-env.mjs"),
  );
  // Type-check an actual consumer without the workspace's TypeScript config.
  await writeFile(
    join(directory, "usage.mts"),
    [
      'import {ContinueWithAgent} from "@agent/react";',
      'ContinueWithAgent({theme:"light"});',
      "// @ts-expect-error The component accepts no custom redirect targets.",
      'ContinueWithAgent({href:"https://wrong.example"});',
      'import { connect, type AgentIdentity, type AgentTransaction } from "@agent/identity";',
      'import { connectLocal } from "@agent/identity/local";',
      'const app = await connectLocal("client-id");',
      "const tx: AgentTransaction = (await app.start()).transaction;",
      "const identity: AgentIdentity = await app.finish(new URL(app.callback), tx);",
      "// @ts-expect-error An app must supply one client authentication method.",
      'await connect({issuer:"issuer",id:"id",callback:"callback"});',
      "// @ts-expect-error The returned identity does not expose access credentials.",
      "identity.access_token;",
    ].join("\n"),
  );
  await run(
    resolve("node_modules/.bin/tsc"),
    [
      "--noEmit",
      "--strict",
      "--target",
      "ES2023",
      "--module",
      "NodeNext",
      "usage.mts",
    ],
    { cwd: directory, timeout: 20000 },
  );
  return {
    setupStarted,
    setup: join(directory, "node_modules/.bin/agent-client-setup"),
    launcher: join(directory, "examples/installed-journal.mjs"),
  };
}
