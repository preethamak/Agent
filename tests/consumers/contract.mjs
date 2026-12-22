import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { nativeClient } from "./native.mjs";

for (const language of ["python", "java"]) {
  test(
    language +
      " package binds the exact website, uses S256 and rejects invalid local registrations",
    async (t) => {
      const home = await mkdtemp(join(tmpdir(), "sdk-contract-"));
      t.after(() => rm(home, { force: true, recursive: true }));
      const id = randomUUID(),
        callback = "http://127.0.0.97:4397/callback";
      await promisify(execFile)(
        process.execPath,
        ["packages/identity/client-setup.mjs", id, callback],
        {
          env: { ...process.env, AGENT_TEST_DB: "1", AGENT_TEST_HOME: home },
        },
      );
      const client = await nativeClient(id, language, home);
      assert.equal(client.callback, callback);
      const { location, transaction: tx } = await client.start();
      const url = new URL(location);
      const params = url.searchParams;
      assert.equal(url.origin + url.pathname, "http://127.0.0.1:4310/auth");
      assert.equal(params.get("redirect_uri"), callback);
      assert.equal(params.get("scope"), "openid");
      assert.equal(params.get("prompt"), "login");
      assert.equal(params.get("response_type"), "code");
      assert.equal(params.get("code_challenge_method"), "S256");
      assert.ok(
        params.get("code_challenge") ===
          createHash("sha256").update(tx.verifier).digest("base64url"),
      );
      assert.ok(
        params.get("nonce") === tx.nonce && params.get("state") === tx.state,
      );
      assert.ok(!location.includes(tx.verifier));
      const { transaction: second } = await client.start();
      assert.ok(
        ["nonce", "state", "verifier"].every(
          (key) => tx[key] && tx[key] !== second[key],
        ),
      );
      assert.ok(
        tx.expires > Date.now() + 540000 && tx.expires <= Date.now() + 600000,
      );
      const response = new URL(callback);
      response.search = new URLSearchParams({
        state: tx.state,
        iss: url.origin,
        code: "example",
      }).toString();
      const failure = language === "python" ? /SignInError/ : /SignInException/;
      await assert.rejects(
        client.finish(response, { ...tx, expires: 0 }),
        failure,
      );
      await assert.rejects(
        client.finish(response, { ...tx, state: "other" }),
        failure,
      );
      const pilot = {
        AGENT_PILOT_ORIGIN: "https://console.pilot.example",
        AGENT_PILOT_ISSUER: "https://auth.pilot.example",
      };
      const hosted = await nativeClient(id, language, home, pilot);
      const login = await hosted.start();
      const target = new URL(login.location);
      assert.equal(
        target.origin + target.pathname,
        pilot.AGENT_PILOT_ISSUER + "/auth",
      );
      assert.equal(target.searchParams.get("redirect_uri"), callback);
      // Reject a response from the local issuer before any network access.
      response.searchParams.set("state", login.transaction.state);
      await assert.rejects(hosted.finish(response, login.transaction), failure);
      for (const invalid of [
        { AGENT_PILOT_ORIGIN: pilot.AGENT_PILOT_ORIGIN },
        { AGENT_PILOT_ISSUER: pilot.AGENT_PILOT_ISSUER },
        { ...pilot, AGENT_PILOT_ISSUER: pilot.AGENT_PILOT_ORIGIN },
        { ...pilot, AGENT_PILOT_ISSUER: "http://auth.pilot.example" },
        { ...pilot, AGENT_PILOT_ISSUER: "https://auth.pilot.example/path" },
        { ...pilot, AGENT_PILOT_ISSUER: "https://auth.pilot.example:8443" },
      ])
        await assert.rejects(
          nativeClient(id, language, home, invalid),
          failure,
        );
      await chmod(join(home, "websites", id, "client.json"), 0o644);
      await assert.rejects(nativeClient(id, language, home), failure);
    },
  );
}
