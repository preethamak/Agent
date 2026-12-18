import { test } from "@playwright/test";
import { isDeepStrictEqual } from "node:util";
import { withHost } from "./host.mjs";

const tasks = {
  margin: "margin_add_book",
  journal: "fieldnotes_save_revision",
};
const tools = [
  "agent_sign_in",
  "agent_sign_out",
  "agent_status",
  "reference_state",
  ...Object.values(tasks),
].sort();

// Keep failures independent of server output. Only stage names and expected
// synthetic counters belong in a Playwright report.
function verify(actual, expected, stage) {
  if (!isDeepStrictEqual(actual, expected))
    throw new Error("Codex host failed at " + stage);
}

export async function visitWithCodex(
  home,
  id,
  kind,
  site,
  before,
  task = tasks[kind],
) {
  if (!task || task !== tasks[kind])
    throw new Error("Unknown reference website");
  const other = kind === "margin" ? tasks.journal : tasks.margin;
  await test.step(
    "Codex · " + kind + " · " + before + " → " + (before + 1),
    async () => {
      await withHost({ home, id, examples: true }, async (inventory, call) => {
        verify(inventory, tools, "tool discovery");
        const status = async (tool, expected, args) =>
          verify(
            await call(tool, args),
            { status: expected },
            tool + " / " + expected,
          );
        await status("agent_status", "idle");
        await status(task, "unavailable");
        await status("reference_state", "unavailable");
        await status("agent_sign_in", "unsupported", { site: "unsupported" });
        await status("agent_sign_in", "signed_in", { site });
        try {
          await status("agent_status", "signed_in");
          await status("agent_sign_in", "busy", { site });
          await status(other, "unavailable");
          const inspect = async (count) =>
            verify(
              await call("reference_state"),
              {
                status: "verified",
                [kind === "margin" ? "books" : "revisions"]: count,
              },
              "reference state",
            );
          await inspect(before);
          verify(
            await call(task),
            { status: "verified", before, after: before + 1 },
            "saved website change",
          );
          await inspect(before + 1);
        } finally {
          await status("agent_sign_out", "signed_out");
        }
        await status("agent_status", "idle");
        await status(task, "unavailable");
      });
    },
  );
}

export async function checkIdentityOnly(home, id, disabled, active) {
  await test.step("Codex · default tools and website disablement", async () => {
    await withHost({ home, id }, async (inventory, call) => {
      verify(
        inventory,
        ["agent_sign_in", "agent_sign_out", "agent_status"],
        "identity-only discovery",
      );
      verify(
        await call("agent_sign_in", { site: disabled }),
        { status: "unavailable" },
        "disabled website",
      );
      verify(
        await call("agent_status"),
        { status: "idle" },
        "failed visit cleanup",
      );
      verify(
        await call("agent_sign_in", { site: active }),
        { status: "signed_in" },
        "active website",
      );
      verify(
        await call("agent_sign_out"),
        { status: "signed_out" },
        "active website logout",
      );
    });
  });
}
