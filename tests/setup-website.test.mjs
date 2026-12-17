import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdtemp,
  writeFile,
  readFile,
  readdir,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const setup = resolve("scripts/setup-website.mjs");
const next = JSON.stringify({ dependencies: { next: "16", react: "19" } });
const react = JSON.stringify({ dependencies: { react: "19" } });
async function project(t, files) {
  const cwd = await mkdtemp(join(tmpdir(), "website-setup-"));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  for (const [file, value] of Object.entries(files))
    await writeFile(join(cwd, file), value);
  const run = async (...args) =>
    (await promisify(execFile)(process.execPath, [setup, ...args], { cwd }))
      .stdout;
  return { cwd, run };
}
for (const [stack, files, expected, absent] of [
  [
    "Next.js",
    { "package.json": next },
    [/identity-0.1.0.tgz/, /react-0.1.0.tgz/],
    /pip install/,
  ],
  [
    "React with Python",
    { "package.json": react, "pyproject.toml": "[project]" },
    [/pip install/, /react-0.1.0.tgz/],
    /identity-0.1.0.tgz/,
  ],
  [
    "Maven",
    { "pom.xml": "<project/>" },
    [/dev.agent:agent-identity:0.1.0/],
    /pip install|npm install/,
  ],
  [
    "frontend only",
    { "package.json": react },
    [/No supported server/, /React/],
    /identity-0.1.0.tgz/,
  ],
  [
    "ambiguous",
    { "requirements.txt": "", "pom.xml": "" },
    [/Multiple backends/],
    /pip install|dev.agent:/,
  ],
  ["Gradle", { "build.gradle.kts": "" }, [/Maven only/], /dev.agent:/],
]) {
  test("Read-only website setup for " + stack, async (t) => {
    const { cwd, run } = await project(t, files);
    const output = await run();
    for (const pattern of expected) assert.match(output, pattern);
    assert.doesNotMatch(output, absent);
    assert.deepEqual((await readdir(cwd)).sort(), Object.keys(files).sort());
  });
}
test("Standalone project guidance installs without npm and refuses existing skills", async (t) => {
  const { cwd, run } = await project(t, { "requirements.txt": "" });
  const install = () => run("--install-skill", "integrate-agent-login");
  assert.match(await install(), /Installed/);
  const file = join(cwd, ".agents/skills/integrate-agent-login/SKILL.md");
  const contents = await readFile(file, "utf8");
  for (const keyword of [
    "AgentClient",
    "ContinueWithAgent",
    "connectLocal",
    "Maven",
    "/auth/agent/start",
    "/workspace",
    'data-agent-session="active"',
    "/pending",
    'data-agent-session="pending"',
  ])
    assert.ok(contents.includes(keyword));
  await writeFile(file, "local customizations");
  await assert.rejects(install(), { code: 1 });
  assert.equal(await readFile(file, "utf8"), "local customizations");
  await assert.rejects(run("--install-skill", "../other"), { code: 2 });
  assert.ok(!(await readdir(cwd)).includes("node_modules"));
});
test("Manifest inspection refuses linked and unreadable manifests", async (t) => {
  const { cwd, run } = await project(t, { broken: "{}" });
  await symlink("broken", join(cwd, "package.json"));
  await assert.rejects(run(), { code: 1 });
});
