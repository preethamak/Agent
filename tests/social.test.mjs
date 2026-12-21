import test from "node:test";
import assert from "node:assert/strict";
import {
  configured,
  beginSocial,
  finishSocial,
} from "../apps/web/app/social.ts";
const base = "https://console.example.org",
  seed = "1".repeat(64);
test("Unconfigured providers stay off and callback state is bound to intent, browser and provider", async () => {
  assert.equal(configured("google", {}), null);
  assert.equal(
    configured("github", {
      AGENT_SOCIAL_LOGIN: "1",
      AGENT_GITHUB_CLIENT_ID: "id",
    }),
    null,
  );
  for (const name of ["google", "github"]) {
    const config = { name, id: "synthetic-client", secret: "synthetic-secret" };
    const url = await beginSocial(config, base, seed, true);
    const q = url.searchParams;
    assert.equal(
      q.get("redirect_uri"),
      base + "/console/auth/" + name + "/callback",
    );
    assert.equal(q.get("code_challenge_method"), "S256");
    assert.equal(q.has("nonce"), name === "google");
    assert.ok(!url.href.includes(config.secret));
    const query = new URLSearchParams({
      state: q.get("state"),
      code: "synthetic",
    });
    await assert.rejects(
      finishSocial(config, base, seed, false, query),
      /Invalid callback/,
    );
    await assert.rejects(
      finishSocial(config, base, "2".repeat(64), true, query),
      /Invalid callback/,
    );
    await assert.rejects(
      finishSocial(
        { ...config, name: name === "google" ? "github" : "google" },
        base,
        seed,
        true,
        query,
      ),
      /Invalid callback/,
    );
    query.append("code", "duplicate");
    await assert.rejects(
      finishSocial(config, base, seed, true, query),
      /Invalid callback/,
    );
  }
});

import { generateKeyPair, exportJWK, SignJWT } from "jose";
for (const name of ["github", "google"])
  test(name + " callback resolves only verified provider IDs", async (t) => {
    const config = { name, id: "example", secret: "fixture" };
    const start = (await beginSocial(config, base, seed, false)).searchParams;
    const query = new URLSearchParams({
      state: start.get("state"),
      code: "fixture",
    });
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    let invalid = false;
    t.mock.method(globalThis, "fetch", async (url, opts) => {
      switch (String(url)) {
        case "https://www.googleapis.com/oauth2/v3/certs":
          return Response.json({
            keys: [{ ...(await exportJWK(publicKey)), kid: "test" }],
          });
        case "https://api.github.com/user":
          return Response.json({ id: invalid ? null : 123, login: "ignore" });
        case "https://oauth2.googleapis.com/token":
        case "https://github.com/login/oauth/access_token": {
          assert.ok(new URLSearchParams(opts.body).get("code_verifier"));
          const id_token =
            name === "google"
              ? await new SignJWT({
                  nonce: invalid ? "wrong" : start.get("nonce"),
                })
                  .setProtectedHeader({ alg: "RS256", kid: "test" })
                  .setIssuedAt()
                  .setExpirationTime("5m")
                  .setSubject("123")
                  .setIssuer("https://accounts.google.com")
                  .setAudience(config.id)
                  .sign(privateKey)
              : undefined;
          return Response.json({
            access_token: "fixture",
            token_type: "bearer",
            id_token,
          });
        }
        default:
          throw Error("Unexpected endpoint");
      }
    });
    assert.equal(await finishSocial(config, base, seed, false, query), "123");
    invalid = true;
    await assert.rejects(finishSocial(config, base, seed, false, query));
  });

test("visitor review binds provider state to the exact host and rejects URL-shaped input", async () => {
  const { visitorHost } = await import("../apps/web/app/social.ts");
  const host = "agent-pilot.abscissa.dev";
  assert.equal(visitorHost(host), host);
  for (const v of [
    null,
    [host],
    "https://" + host,
    host + "/path",
    host + "?next=other",
    "untrusted.localhost",
    host + "@other.dev",
  ])
    assert.equal(visitorHost(v), undefined);
  for (const name of ["github", "google"]) {
    const config = { name, id: "fixture", secret: "fixture" };
    const url = await beginSocial(config, base, seed, host);
    assert.equal(
      url.searchParams.get("redirect_uri"),
      base + "/console/auth/" + name + "/callback",
    );
    assert.equal(url.href.includes(host), false);
    const query = new URLSearchParams({
      state: url.searchParams.get("state"),
      code: "fixture",
    });
    for (const wrong of [true, false, "other.example.org"])
      await assert.rejects(
        finishSocial(config, base, seed, wrong, query),
        /Invalid callback/,
      );
  }
});
