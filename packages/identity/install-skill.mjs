#!/usr/bin/env node
import { join } from "node:path";
import { installSkill, names } from "./project-skill.mjs";
const [name, ...extra] = process.argv.slice(2);
if (extra.length || !names.includes(name)) {
  console.error("Choose one project skill: " + names.join(", "));
  process.exitCode = 2;
} else {
  try {
    await installSkill(join(import.meta.dirname, "skills"), name);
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
