import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPlan } from "./agent-trial.mjs";

const cards = [
  { ref: "first", kind: "margin", approved: true, before: 0 },
  { ref: "hold", kind: "journal", approved: false },
  { ref: "last", kind: "journal", approved: true, before: 1 },
];
const valid =
  "first margin_add_book 0\nhold skip -\nlast fieldnotes_save_revision 1";

test("Only approved jobs reach the executor, in order", () => {
  assert.deepEqual(checkPlan(cards, valid), [
    { ...cards[0], action: "margin_add_book" },
    { ...cards[2], action: "fieldnotes_save_revision" },
  ]);
});
test("Reject the entire plan before execution on a stale count, missing approval or wrong action", () => {
  for (const raw of [
    "",
    valid.repeat(2),
    valid.replace("last", "first"),
    valid.replace("revision 1", "revision 2"),
    valid.replace("skip -", "fieldnotes_save_revision 0"),
    valid.replace("fieldnotes_save_revision", "margin_add_book"),
    valid.replace("first", "yesterday"),
    valid + " extra",
    valid.replace("margin_add_book", "agent_sign_in"),
    valid.split("\n").reverse().join("\n"),
    "a".repeat(513),
  ])
    assert.throws(() => checkPlan(cards, raw));
});
