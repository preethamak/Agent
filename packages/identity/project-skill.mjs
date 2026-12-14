import { constants } from "node:fs";
import { copyFile, lstat, mkdir } from "node:fs/promises";
import { join } from "node:path";

export const names = [
  "integrate-agent-login",
  "pair-agent-runtime",
  "sign-in-as-agent",
];

export async function installSkill(source, name) {
  if (!names.includes(name)) throw new Error("Unknown skill");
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
    join(source, name, "SKILL.md"),
    join(directory, "SKILL.md"),
    constants.COPYFILE_EXCL,
  );
}
