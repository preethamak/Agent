import { test, expect } from "@playwright/test";
import { findAgentEntry } from "../packages/runtime/entry.mjs";
const origin = "https://partner.example.org";
test("an agent can start on a normal homepage and discover the account page", async ({
  page,
}) => {
  await page.route(origin + "/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body:
        route.request().url() === origin + "/account"
          ? '<a href="/auth/agent/start">Continue with Agent</a>'
          : '<a href="/account">Sign in</a>',
    }),
  );
  await page.goto(origin + "/");
  expect(await findAgentEntry(page, origin)).not.toBeNull();
  expect(page.url()).toBe(origin + "/account");
  await page.setContent('<a href="/other">Continue with Agent</a>');
  expect(await findAgentEntry(page, origin)).toBeNull();
  await page.setContent(
    '<a href="/auth/agent/start">Continue with Agent</a>'.repeat(2),
  );
  expect(await findAgentEntry(page, origin)).toBeNull();
  expect(
    await findAgentEntry(page, "https://unrelated.example.org"),
  ).toBeNull();
});
