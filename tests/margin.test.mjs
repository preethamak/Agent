import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Shelf } from "../apps/margin/shelf.mjs";
import { ephemeralStore } from "../apps/margin/ephemeral.mjs";
import {
  developmentCallback,
  marginCallback,
} from "@agent/identity/development";

test("A Margin link offer requires a live issuing session and expires independently", () => {
  let now = 0;
  const offers = ephemeralStore(120, () => now);
  const sessions = ephemeralStore(900, () => now);
  try {
    const alice = sessions.put({ kind: "human" });
    const bob = sessions.put({ kind: "human" });
    const issue = (person) =>
      offers.put({
        person,
        active: sessions.active(person === "Alice" ? alice : bob),
      });
    const first = issue("Alice");
    const second = issue("Bob");
    offers.discard((offer) => offer.person === "Alice");
    assert.equal(offers.read(first), null);
    const last = issue("Alice");
    now += 1000;
    sessions.read(alice, true);
    assert.equal(offers.read(last, true).active(), false);
    assert.equal(offers.read(last), null);
    now = 119999;
    assert.equal(offers.read(second).active(), true);
    now = 120000;
    assert.equal(offers.read(second, true), null);
    assert.ok(sessions.read(bob));
  } finally {
    offers.close();
    sessions.close();
  }
});

test("Only the exact Margin callback is registered for the passkey host", () => {
  assert.equal(developmentCallback(marginCallback)?.sector, "margin.localhost");
  for (const url of [
    marginCallback.replace("4321", "4411"),
    marginCallback + "/",
    marginCallback.replace("margin.", "other."),
    marginCallback + "?redirect=x",
    marginCallback.replace("http://", "https://"),
  ])
    assert.equal(developmentCallback(url), null);
});

test("Sign-in attempts are single-use, scoped to their store and expire at the boundary", () => {
  let now = 1;
  const attempts = ephemeralStore(120, () => now);
  const sessions = ephemeralStore(900, () => now);
  try {
    const ticket = attempts.put({ mode: "login" });
    assert.equal(sessions.read(ticket), null);
    assert.deepEqual(attempts.read(ticket, true), { mode: "login" });
    assert.equal(attempts.read(ticket, true), null);
    const pending = attempts.put({ mode: "agent" });
    const signedIn = sessions.put({ kind: "human" });
    now += 120000;
    assert.equal(attempts.read(pending, true), null);
    assert.deepEqual(sessions.read(signedIn), { kind: "human" });
    const valid = sessions.active(signedIn);
    assert.ok(valid());
    now += 780000;
    assert.equal(valid(), false);
    assert.equal(sessions.read(signedIn), null);
  } finally {
    attempts.close();
    sessions.close();
  }
});

test("The account owner scopes all book updates, including equal names and subjects from different issuers", () => {
  const shelf = new Shelf(":memory:");
  try {
    const person = shelf.createHuman(randomUUID(), "Reader", {
      id: randomUUID(),
      publicKey: new Uint8Array([1]),
      counter: 0,
    });
    const identity = { issuer: "https://one.example", subject: randomUUID() };
    const agent = shelf.resolveAgent(identity);
    const other = shelf.resolveAgent({
      ...identity,
      issuer: "https://two.example",
    });
    const third = shelf.resolveAgent({ ...identity, subject: randomUUID() });
    assert.equal(shelf.link(agent.id, person.id), false);
    assert.equal(shelf.link(person.id, agent.id), true);
    const link = shelf.linkFor(agent.id);
    assert.equal(shelf.linkFor(person.id), link);
    assert.equal(shelf.link(person.id, other.id), false);
    assert.equal(shelf.unlink(other.id, link), false);
    assert.equal(shelf.unlink(person.id, link), true);
    assert.equal(shelf.link(person.id, agent.id), true);
    assert.equal(shelf.unlink(person.id, link), false);
    assert.equal(new Set([person.id, agent.id, other.id, third.id]).size, 4);
    assert.equal(shelf.resolveAgent(identity).id, agent.id);
    assert.equal(person.name, agent.name);
    shelf.add(agent.id, "Middlemarch");
    const [book] = shelf.books(agent.id);
    for (const account of [person, other, third]) {
      assert.equal(shelf.mark(account.id, book.id, true), false);
      assert.equal(shelf.books(account.id).length, 0);
    }
    assert.equal(shelf.books(agent.id)[0].finished, 0);
    assert.equal(shelf.mark(agent.id, book.id, true), true);
    assert.equal(shelf.books(agent.id)[0].finished, 1);
  } finally {
    shelf.close();
  }
});

test("An interactive agent attempt can outlast a passkey prompt without extending it", () => {
  let now = 0;
  const attempts = ephemeralStore(600, () => now);
  try {
    const human = attempts.put("passkey", 120);
    const agent = attempts.put("agent");
    assert.throws(() => attempts.put("other", 601), RangeError);
    now = 120000;
    assert.equal(attempts.read(human), null);
    now = 305000;
    assert.equal(attempts.read(agent), "agent");
    now = 600000;
    assert.equal(attempts.read(agent), null);
  } finally {
    attempts.close();
  }
});
