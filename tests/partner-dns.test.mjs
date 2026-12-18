import { test } from "node:test";
import assert from "node:assert/strict";
import { partnerCallback } from "@agent/identity/development";
import { checkTxt } from "@agent/registry/domain-dns";

test("Partner registration accepts a canonical HTTPS host and a single exact return path", () => {
  const path = "/auth/agent/callback",
    origin = "https://tools.example.org";
  assert.deepEqual(partnerCallback(origin + path), {
    origin,
    callback: origin + path,
    sector: "tools.example.org",
  });
  for (const name of [
    "http://tools.example.org",
    origin + ":443",
    origin + ":8080",
    "https://127.0.0.1",
    "https://host.localhost",
    "https://user@tools.example.org",
    "https://*.example.org",
    "https://tools.example.org.",
    "https://-bad.example.org",
    "https://xn--bcher-kva.org",
    "https://TOOLS.example.org",
    "https://host.internal",
  ])
    assert.equal(partnerCallback(name + path), null);
  for (const suffix of [
    "/",
    path + "/",
    path + "\n",
    path + "?x=1",
    path + "#section",
    "/x/.." + path,
  ])
    assert.equal(partnerCallback(origin + suffix), null);
});
test("DNS proof requires one complete TXT value at the exact owner name", async (t) => {
  const name = "_agent.tools.example.org",
    token = "continue-with-agent=synthetic";
  const txt = { name: name + ".", type: 16, data: JSON.stringify(token) };
  let body = { Status: 0, TC: false, Answer: [txt] },
    status = 200;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(
      url.origin + url.pathname,
      "https://cloudflare-dns.com/dns-query",
    );
    assert.deepEqual(
      [...url.searchParams],
      [
        ["name", name],
        ["type", "TXT"],
      ],
    );
    assert.equal(opts.redirect, "manual");
    return Response.json(body, { status });
  });
  assert.equal(await checkTxt(name, token), true);
  for (const bad of [
    { name: "_agent.example.org." },
    { type: 5 },
    { data: token + "1" },
    { data: JSON.stringify("prefix " + token) },
  ]) {
    body.Answer = [{ ...txt, ...bad }];
    assert.equal(await checkTxt(name, token), false);
  }
  body = { Status: 3 };
  assert.equal(await checkTxt(name, token), false);
  for (const bad of [{ Status: 2 }, { Status: 0, TC: true, Answer: [txt] }]) {
    body = bad;
    await assert.rejects(checkTxt(name, token));
  }
  body = { Status: 0, Answer: [txt] };
  status = 302;
  await assert.rejects(checkTxt(name, token));
});
