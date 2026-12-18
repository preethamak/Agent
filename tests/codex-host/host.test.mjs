import { test } from "node:test";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { withHost, toolOutput, snippet } from "./host.mjs";

test("The printed host settings only opt into reference actions on request", () => {
  const text = snippet();
  assert.match(text, /^\[mcp_servers\.agent_local\]/);
  assert.match(
    text,
    /^env_vars = \["AGENT_INSTALLATION", "AGENT_PILOT_ORIGIN", "AGENT_PILOT_ISSUER"\]$/m,
  );
  assert.doesNotMatch(
    text,
    /--examples|AGENT_TEST|installation\.json|PRIVATE KEY/,
  );
  const actions = snippet("--examples");
  assert.notEqual(actions, text);
  assert.equal(actions.replace(',"--examples"', ""), text);
  for (const args of [["--other"], ["--examples", "--examples"]])
    assert.throws(() => snippet(...args), { status: 2 });
});

test("A fresh Codex host discovers just the three identity tools without examples", async () => {
  // The paused server has no identity. This checks host transport only.
  await withHost(null, async (tools, call) => {
    assert.deepEqual(tools, [
      "agent_sign_in",
      "agent_sign_out",
      "agent_status",
    ]);
    assert.ok(
      isDeepStrictEqual(await call("agent_status"), { status: "idle" }),
    );
    assert.ok(
      isDeepStrictEqual(await call("agent_sign_in", { site: "unsupported" }), {
        status: "unsupported",
      }),
    );
    assert.ok(
      isDeepStrictEqual(await call("agent_sign_out"), { status: "idle" }),
    );
  });
});

test("Host rejects conflicting text, unexpected blocks and error responses", () => {
  const structuredContent = { status: "idle" };
  const block = { type: "text", text: JSON.stringify(structuredContent) };
  assert.deepEqual(
    toolOutput({ structuredContent, content: [block] }),
    structuredContent,
  );
  for (const result of [
    { structuredContent, content: [{ ...block, text: "{}" }] },
    { structuredContent, content: [block, block] },
    { structuredContent, content: [block], isError: true },
    { structuredContent, content: [] },
  ])
    assert.throws(() => toolOutput(result), /MCP/);
});
