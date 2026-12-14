import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, symlink, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { installPackage } from "../installed-sdk.mjs";
import { withHost } from "./host.mjs";

const run = promisify(execFile);
const names = [
  "integrate-agent-login",
  "pair-agent-runtime",
  "sign-in-as-agent",
];

test("Codex discovers all three project skills from an installed SDK", async (t) => {
  const base = await mkdtemp(join(tmpdir(), "agent-skills-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const cwd = join(base, "website");
  await installPackage(cwd);
  await run("git", ["init", "-q"], { cwd });
  const cli = join(cwd, "node_modules/.bin/agent-skills");
  const install = (name) => run(cli, [name], { cwd });
  const local = join(cwd, ".agents/skills");
  await assert.rejects(install("../outside"), { code: 2 });
  for (const name of names) {
    const file = join(local, name, "SKILL.md");
    await install(name);
    await assert.rejects(install(name), { code: 1 });
    assert.equal(
      await readFile(file, "utf8"),
      await readFile(resolve(".agents/skills", name, "SKILL.md"), "utf8"),
    );
  }
  await withHost(null, async (_tools, _call, skills) => {
    const result = await skills(cwd);
    assert.ok(result, "Host did not return the project");
    assert.equal(result.errors.length, 0);
    const project = result.skills.filter((item) => item.scope === "repo");
    assert.deepEqual(project.map((s) => s.name).sort(), names);
    for (const skill of project) {
      assert.equal(skill.enabled, true);
      assert.equal(skill.path, join(local, skill.name, "SKILL.md"));
      assert.ok(
        skill.description.length > 20 && skill.description.length <= 1024,
      );
    }
  });
  // A link at a project boundary must not redirect installation.
  const next = await mkdtemp(join(base, "another-"));
  const outside = await mkdtemp(join(base, "outside-"));
  await symlink(outside, join(next, ".agents"), "dir");
  await assert.rejects(run(cli, [names[0]], { cwd: next }), { code: 1 });
  assert.deepEqual(await readdir(outside), []);
});
