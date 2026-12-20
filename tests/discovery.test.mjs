import { test } from "node:test";
import assert from "node:assert/strict";
import {
  discover,
  publicOrigin,
  guideOrigin,
  robots,
  sitemap,
} from "../apps/web/app/discovery.ts";

test("Keep previews and malformed origins out of published URLs", () => {
  for (const value of [
    undefined,
    "",
    "http://app.example.org",
    "https://localhost",
    "https://127.0.0.1",
    "https://site.app.github.dev",
    "https://app.workers.dev",
    "https://site.pages.dev",
    "https://site.vercel.app",
    "https://account@app.example.org",
    "https://app.example.org/docs",
    "https://app.example.org?source=other",
    "https://app.example.org:8080",
    "https://app.example.org#other",
  ]) {
    const origin = publicOrigin(value);
    assert.equal(origin, null);
    assert.equal(sitemap(origin), null);
    assert.equal(robots(origin), "User-agent: *\nDisallow: /\n");
    const meta = discover("/docs", "sample", "description", origin);
    assert.equal(meta.robots.index, false);
    assert.equal(meta.alternates, undefined);
  }
});

test("A Vercel project alias can publish the guide independently from SEO", () => {
  assert.equal(
    guideOrigin("agent-123.vercel.app"),
    "https://agent-123.vercel.app",
  );
  assert.equal(guideOrigin("agent.example.org"), "https://agent.example.org");
  for (const host of [
    undefined,
    "",
    "localhost",
    "127.0.0.1",
    "owner@site.vercel.app",
    "preview.site.vercel.app",
    "site.vercel.app/path",
    "site.vercel.app/",
    "https://site.vercel.app",
    "site.vercel.app:443",
    "app.example.org/",
    "app.example.org?user=x",
    "site.vercel.app#foo",
    "site.vercel.app\n",
    "-site.vercel.app",
    "example.workers.dev",
  ])
    assert.equal(guideOrigin(host), null, host);
  assert.equal(
    robots(null, true),
    "User-agent: *\nAllow: /get-started.md\nAllow: /llms.txt\nDisallow: /\n",
  );
  assert.equal(sitemap(null), null);
});

test("Opt-in metadata agrees with the public sitemap locations", () => {
  const origin = publicOrigin("https://agent.example.org/");
  assert.equal(origin, "https://agent.example.org");
  assert.ok(robots(origin).includes("Sitemap: " + origin + "/sitemap.xml"));
  const routes = [
    "/",
    "/docs",
    "/integrate",
    "/playground",
    "/get-started",
    "/security",
  ];
  assert.deepEqual(
    Array.from(sitemap(origin).matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1]),
    routes.map((path) => origin + path),
  );
  for (const path of routes) {
    const meta = discover(path, "sample", "description", origin);
    assert.equal(meta.alternates.canonical, origin + path);
    assert.equal(meta.openGraph.url, meta.alternates.canonical);
    assert.equal(meta.twitter.title, "sample");
    assert.equal(meta.robots.index, true);
  }
});
