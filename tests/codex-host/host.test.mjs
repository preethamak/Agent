import { test } from "node:test";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { withHost, toolOutput } from "./host.mjs";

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
