import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { verify } from "./verify-beta.mjs";

export function deploymentChecks(expected, combined) {
  if (!/^[a-f0-9]{40}$/.test(expected) || combined.sha !== expected)
    throw Error("Expected the current Agent main commit");
  return Object.fromEntries(
    ["agent", "agent-issuer"].map((project) => {
      const status = combined.statuses.find(
        (s) => s.context === "Vercel - " + project,
      );
      return [project, status?.state === "success"];
    }),
  );
}

if (import.meta.main) {
  const expected = process.argv[2];
  const combined = JSON.parse(
    execFileSync("gh", ["api", "repos/preethamak/Agent/commits/main/status"], {
      encoding: "utf8",
    }),
  );
  const deployments = deploymentChecks(expected, combined);
  const manifest = await readFile(
    new URL("../apps/web/public/downloads/SHA256SUMS.txt", import.meta.url),
  );
  const result = await verify(manifest);
  const ready = result.ready && Object.values(deployments).every(Boolean);
  console.log(
    JSON.stringify(
      { ...result, revision: expected, deployments, ready },
      null,
      2,
    ),
  );
  if (!ready) process.exitCode = 1;
}
