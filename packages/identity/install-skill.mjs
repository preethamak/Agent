#!/usr/bin/env node
import { constants } from "node:fs";
import { copyFile, lstat, mkdir } from "node:fs/promises";
import { join } from "node:path";

const names = [
  "integrate-agent-login",
  "pair-agent-runtime",
  "sign-in-as-agent",
];
const [name, ...extra] = process.argv.slice(2);
if (extra.length || !names.includes(name)) {
  console.error("Choose one project skill: " + names.join(", "));
  process.exitCode = 2;
} else {
  try {
    let directory = process.cwd();
    for (const part of [".agents", "skills", name]) {
      directory = join(directory, part);
      try {
        await mkdir(directory);
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
      if (!(await lstat(directory)).isDirectory())
        throw new Error("Invalid directory");
    }
    await copyFile(
      join(import.meta.dirname, "skills", name, "SKILL.md"),
      join(directory, "SKILL.md"),
      constants.COPYFILE_EXCL,
    );
    console.log("Installed .agents/skills/" + name + "/SKILL.md");
  } catch (error) {
    console.error(
      error.code === "EEXIST"
        ? "An existing skill was left unchanged."
        : "Cannot install the skill. Check the project directory and permissions.",
    );
    process.exitCode = 1;
  }
}
