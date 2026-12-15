import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { expect } from "@playwright/test";

import { pilotEnv, testTrust } from "./consumers/pilot-env.mjs";
const directory = resolve("packages/python-runtime");
function launch(home, args, input = "", installation = "") {
  return new Promise((resolve, reject) => {
    const child = execFile(
      directory + "/.venv/bin/python",
      args,
      {
        cwd: directory,
        timeout: 45000,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          AGENT_TEST_DB: "1",
          ...pilotEnv(),
          ...testTrust(),
          AGENT_TEST_HOME: home,
          AGENT_INSTALLATION: installation,
        },
      },
      (error, stdout, stderr) => {
        if (error) {
          // Report only known stage names, never request data or page URLs.
          const stage = stderr.match(
            /(Tool discovery failed|Pairing failed|MCP operation failed|Unverified website task|Website logout unconfirmed|Sign-in [a-z_]+|Invalid sign-in output|Unknown website must be refused|Expected a fresh browser|Active task replaced)/,
          )?.[0];
          return reject(
            new Error(
              stage ?? "Python process failed. Check the isolated environment.",
            ),
          );
        }
        resolve(stdout.trim());
      },
    );
    child.stdin.on("error", reject);
    child.stdin.end(input);
  });
}

export async function pairPython(home, request) {
  const result = JSON.parse(
    await launch(home, ["enrollment.py"], request + "\n"),
  );
  expect(Object.keys(result).sort()).toEqual([
    "fingerprint",
    "installation",
    "status",
  ]);
  expect(result.status).toBe("pending");
  return result;
}

export async function visitPython(home, installation, kind, id, before) {
  const line = await launch(home, ["visit.py", kind, id], "", installation);
  expect(line).toBe(
    `MCP 2026-07-28 · ${kind} ${before} → ${before + 1} · signed out`,
  );
}
