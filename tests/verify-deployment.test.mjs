import assert from "node:assert/strict";
import test from "node:test";
import { deploymentChecks } from "../scripts/verify-deployment.mjs";
test("both projects must report success for the intended main revision", () => {
  const sha = "a".repeat(40);
  const statuses = ["agent", "agent-issuer"].map((p) => ({
    context: "Vercel - " + p,
    state: "success",
  }));
  const check = (entries) => deploymentChecks(sha, { sha, statuses: entries });
  assert.deepEqual(check(statuses), { agent: true, "agent-issuer": true });
  assert.equal(check(statuses.slice(0, 1))["agent-issuer"], false);
  assert.equal(
    check([{ ...statuses[0], state: "failure" }, ...statuses]).agent,
    false,
  );
  assert.equal(
    check([statuses[0], { ...statuses[1], state: "pending" }])["agent-issuer"],
    false,
  );
  assert.throws(() => deploymentChecks("b".repeat(40), { sha, statuses }));
  assert.throws(() => deploymentChecks("main", { sha: "main", statuses }));
});
