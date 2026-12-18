import { randomInt, randomUUID } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";

const tasks = {
  margin: {
    job: "Add one book to the reading list",
    action: "margin_add_book",
  },
  journal: {
    job: "Save one revision in the journal",
    action: "fieldnotes_save_revision",
  },
};

// The planner never receives a client ID, URL, session, account or key.
// Validate the entire batch before opening the first website.
export function checkPlan(cards, raw) {
  if (raw.length > 512) throw Error("Oversized plan");
  const lines = raw.trim().split(/\r?\n/);
  if (lines.length !== cards.length) throw Error("Incomplete plan");
  const plan = [];
  for (const [i, line] of lines.entries()) {
    const [ref, action, count, ...extra] = line.trim().split(/\s+/);
    const card = cards[i];
    if (
      card.ref !== ref ||
      extra.length ||
      action !== (card.approved ? tasks[card.kind].action : "skip") ||
      count !== (card.approved ? String(card.before) : "-")
    )
      throw Error("Invalid plan. No actions taken.");
    if (card.approved) plan.push({ ...card, action });
  }
  return plan;
}

async function requestPlan(dir, wave, cards) {
  const prompt =
    cards
      .map((c) =>
        [
          c.ref,
          c.runtime,
          tasks[c.kind].job,
          c.approved ? "approved" : "awaiting approval",
        ].join(" | "),
      )
      .join("\n") + "\n";
  await writeFile(join(dir, "jobs" + wave), prompt);
  console.log("Awaiting plan" + wave + " in " + dir + "\n" + prompt);
  const path = join(dir, "plan" + wave);
  for (let i = 0; i < 900; i++) {
    try {
      return checkPlan(cards, await readFile(path, "utf8"));
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
    await delay(250);
  }
  throw Error("Planner timeout");
}

export async function runTrial(visit, account) {
  const dir = await mkdtemp(join(tmpdir(), "agent-trial-"));
  const known = new Map();
  try {
    for (const wave of [1, 2]) {
      const cards = [];
      for (const kind of Object.keys(tasks)) {
        for (const runtime of ["node", "python"]) {
          cards.push({ kind, runtime, approved: true });
        }
      }
      cards.push({ ...cards[randomInt(cards.length)], approved: false });
      for (let i = cards.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [cards[i], cards[j]] = [cards[j], cards[i]];
      }
      const counts = { margin: 2 * (wave - 1), journal: 2 * (wave - 1) };
      for (const card of cards) {
        card.ref =
          wave + "-" + cards.indexOf(card) + "-" + randomUUID().slice(0, 6);
        if (card.approved) card.before = counts[card.kind]++;
      }
      const plan = await requestPlan(dir, wave, cards);
      for (const card of plan) {
        await visit(card);
        const row = account(card.kind);
        if (
          !row?.id ||
          !row.subject ||
          (known.has(card.kind) &&
            !isDeepStrictEqual(known.get(card.kind), row))
        )
          throw Error("Website account continuity failed");
        known.set(card.kind, row);
        if (
          new Set(Array.from(known.values(), (r) => r.subject)).size !==
          known.size
        )
          throw Error("Expected distinct subjects");
        console.log(
          "Verified",
          card.runtime,
          card.kind,
          card.before,
          "->",
          card.before + 1,
          "and signed out",
        );
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
