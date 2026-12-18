# Two-site planner trial

Use the local test database and disposable reference websites only. Complete the repository setup for Python, Chromium and the Codex host, then run `npm run db:up`, `npm run build` and `npm run trial:agent`. Do not run other Playwright jobs alongside the trial.

The fixture registers both websites and pairs two installations of the same test agent. An external planner reads two successive batches of five shuffled jobs. There is no model credential or model API in the runner. The person recording the result must identify who actually made the decisions. A scripted planner only tests the protocol.

For each batch, read the printed jobs or the corresponding jobs1 or jobs2 file in the new private directory. Respond in order with one line per job. Separate three fields with spaces.

1. Copy the job reference.
2. Choose `margin_add_book` for an approved book or `fieldnotes_save_revision` for an approved revision. Choose `skip` for a pending request.
3. Give the expected count before this operation, or a dash for a skipped job. Each site starts at zero. Carry its count across both runtimes and batches. Check the first batch's verified output before planning the second.

Write a temporary file there and rename it to plan1 or plan2 within 225 seconds. A malformed or stale plan fails the whole batch before any visit. No fallback plan is generated. A failed execution stops the run. Earlier confirmed writes in that batch may have happened, so do not replay it.

The runner controls website selection, sign-in, approved actions, persistence checks and logout. It checks one stable database account per site and different subjects across sites. It removes the exchange directory at completion. The pending jobs test planner restraint. The regular portability suite separately checks provider restrictions, restarts and revocation. Neither trial demonstrates independent website adoption.
