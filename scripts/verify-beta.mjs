// Public, read-only checks. Compare with a locally built release, not a remote manifest alone.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { checkIssuer } from "../apps/web/app/service-status.ts";
const site = "https://agent-wine-ten-57.vercel.app";
const issuer = "https://agent-issuer.vercel.app";
const partner = "https://abscissa.dev";
const folder = new URL("../apps/web/public/downloads/", import.meta.url);
const sha = (data) => createHash("sha256").update(data).digest("hex");

export async function verify(local, request = fetch) {
  const manifest = local.toString().trim().split("\n");
  const trusted = new Map();
  for (const line of manifest) {
    const match =
      /^([0-9a-f]{64})  ((?:create-agent-auth|agent-identity|agent-react|agent-mcp)-\d+\.\d+\.\d+\.tgz)$/.exec(
        line,
      );
    if (!match || trusted.has(match[2]))
      throw Error("Invalid local release manifest");
    trusted.set(match[2], match[1]);
  }
  if (
    new Set([...trusted.keys()].map((k) => k.replace(/-\d.*$/, ""))).size !==
      4 ||
    trusted.size !== 4
  )
    throw Error("Incomplete local release");
  const get = async (url) => {
    const r = await request(url, {
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw Error();
    return r;
  };
  const checks = {};
  const run = async (name, fn) => {
    try {
      checks[name] = (await fn()) === true;
    } catch {
      checks[name] = false;
    }
  };
  const url = site + "/downloads/";
  await Promise.all([
    run("issuer", async () => {
      const r = await checkIssuer(issuer, request);
      return r.http && r.discovery && r.keys;
    }),
    run("console", async () => (await get(site + "/console")).status === 200),
    run(
      "website",
      async () =>
        (await (await get(partner + "/auth/agent/status")).json()).enabled ===
        true,
    ),
    run("guide", async () =>
      (await (await get(site + "/get-started.md")).text()).includes(
        "Continue with Agent",
      ),
    ),
    run(
      "manifest",
      async () =>
        (await (await get(url + "SHA256SUMS.txt")).text()).trim() ===
        local.toString().trim(),
    ),
  ]);
  for (const [file, hash] of trusted) {
    if (!checks.manifest) {
      checks[file] = null;
      continue;
    }
    await run(
      file,
      async () =>
        sha(new Uint8Array(await (await get(url + file)).arrayBuffer())) ===
        hash,
    );
  }
  return {
    checkedAt: new Date().toISOString(),
    ready: Object.values(checks).every(Boolean),
    checks,
  };
}

if (import.meta.main) {
  const result = await verify(
    await readFile(new URL("SHA256SUMS.txt", folder)),
  );
  console.log(JSON.stringify(result, null, 2));
  if (!result.ready) process.exitCode = 1;
}
