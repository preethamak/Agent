import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verify } from "../scripts/verify-beta.mjs";
const issuer = "https://agent-issuer.vercel.app";
const hash = createHash("sha256").update("release").digest("hex");
const manifest = [
  "create-agent-auth",
  "agent-mcp",
  "agent-identity",
  "agent-react",
]
  .map((n) => hash + "  " + n + "-0.3.1.tgz")
  .join("\n");

async function fixture(url, options) {
  assert.equal(options.redirect, "error");
  assert.equal(options.credentials, "omit");
  const path = new URL(url).pathname;
  if (path === "/healthz") return new Response(null, { status: 204 });
  if (path.endsWith("openid-configuration"))
    return Response.json({
      issuer,
      authorization_endpoint: issuer + "/auth",
      token_endpoint: issuer + "/token",
      jwks_uri: issuer + "/jwks",
    });
  if (path === "/jwks")
    return Response.json({ keys: [{ kid: "test", kty: "EC" }] });
  if (path.endsWith("/status")) return Response.json({ enabled: true });
  if (path.endsWith(".txt")) return new Response(manifest);
  if (path.endsWith(".md")) return new Response("Continue with Agent");
  return new Response("release");
}
test("hosted downloads must match the local release", async () => {
  assert.ok((await verify(manifest, fixture)).ready);
  for (const suffix of [
    ".txt",
    ".tgz",
    "/status",
    "/jwks",
    "/console",
    ".md",
  ]) {
    const result = await verify(manifest, (url, opts) =>
      url.endsWith(suffix)
        ? new Response("unavailable", { status: 503 })
        : fixture(url, opts),
    );
    assert.equal(result.ready, false);
  }
  const wrong = await verify(manifest, (url, opts) =>
    url.endsWith(".tgz") ? new Response("older") : fixture(url, opts),
  );
  assert.equal(wrong.ready, false);
  await assert.rejects(
    verify(manifest.replace("agent-mcp", "agent-react"), fixture),
  );
});
