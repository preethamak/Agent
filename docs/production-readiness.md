# Public launch review · 18 December 2026

**Decision — continue internal testing with synthetic accounts.** Hold external invitations until a restricted HTTPS environment passes the operational checks below. Open public registration only after independently maintained websites can onboard and an agent can return reliably.

The implementation reviewed is `5358fe2`. The primary reviewer built and ran the implementation. A second agent independently evaluated the supplied implementation and test evidence. It did not run a second environment or perform a third-party security audit.

## Ratings

Each area carries 20 points. Scores reflect engineering judgment about public self-service readiness. The figures are neither reliability percentages nor a count of completed tasks. A working local fixture earns partial credit. The highest scores require repeatable use with independent operators.

| Area                           | Primary | Second agent | What limits the score                                                                                                                                                           |
| ------------------------------ | ------: | -----------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and account isolation |      16 |           16 | Local passkey, enrollment, separation, returning-account and revocation scenarios pass. Recovery on real devices and production key custody remain open.                        |
| Onboarding                     |      17 |           16 | The same instructions work in HTML, Markdown and a checkout. Builders still need a trusted private checkout and unpublished packages.                                           |
| Agent interoperability         |      14 |           14 | Two runtimes preserved the same account on each site. A model selected actions. A fixture executed the browser flows. Other clients have connection or discovery evidence only. |
| Deployment and reliability     |      10 |            9 | A packaged Worker and Node issuer passed local HTTPS checks. Public DNS, live quotas, managed signing, hosted rollback and recovery are outstanding.                            |
| Independent rollout            |       3 |            3 | The partner fixture uses separate workspaces and simulated DNS. No independent organization has completed the pilot.                                                            |
| **Total**                      |  **60** |       **58** | **Both reviewers hold public launch.**                                                                                                                                          |

The primary review gave one additional point for the offline fallback and one for the successful recovery of the Worker rehearsal after a build change. Neither changes the release decision.

## Reproduce the evidence

Start with [the environment guide](run.md) and stop manual examples before running browser checks. Use a private test environment. Run Playwright suites one at a time because they share ports. Keep live credentials out of the trial.

| Evidence                   | Result                                                                                                                                                                 | How to check                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit, database and browser | 77 unit/database tests, 47 Chromium scenarios, build, type checks and formatting passed                                                                                | `npm run check` followed by `npm run format:check`                                                                                                          |
| Packages and skills        | Four consumer checks and five MCP host/profile smoke checks passed                                                                                                     | `npm run sdk:all`, then `node --test tests/consumers/contract.mjs tests/consumers/react.mjs tests/codex-host/skills.test.mjs` and `npm run test:host:smoke` |
| Pilot configuration        | 11 tests passed. The Worker dry run reported 498.49 KiB compressed with no upload.                                                                                     | `npm run check:pilot`                                                                                                                                       |
| Isolated HTTPS             | Seven focused checks passed. These cover discovery, five onboarding scenarios and a partner return with revocation. The DNS answer and certificate are local fixtures. | Run the focused command below after building the pilot and SDKs.                                                                                            |
| Agent-directed decisions   | Two shuffled batches, ten requests, eight verified changes with sign-out, two pending requests skipped                                                                 | [Two-site planner protocol](agent-trial.md)                                                                                                                 |

The first HTTPS rehearsal failed during startup because its loader expected `index.mjs` while the package emitted `index.js`. The loader now checks the build manifest and uses its declared entry. The corrected rehearsal passed.

```sh
AGENT_TEST_NODE_ISSUER=1 AGENT_TEST_HTTPS=1 AGENT_TEST_SDK=1 \
AGENT_SECOND_RUNTIME=python AGENT_WEBSITE_SDK=node \
bash scripts/check-worker.sh tests/onboarding.spec.ts tests/discovery.spec.ts tests/partner.spec.mjs
```

## Planner result

The model read each batch, selected only permitted operations and tracked the counts across installations. It read the confirmed state before submitting the second batch. The runner provisioned test identities, opened fresh browsers, performed sign-in, saved the change, checked account continuity and confirmed logout. The trial exercises reasoning within a prepared environment. It leaves unaided discovery, setup and task execution by an external agent unmeasured.

| Batch | Installation         | Website    | Count before → after |
| ----- | -------------------- | ---------- | -------------------- |
| 1     | Python MCP via Codex | Fieldnotes | 0 → 1                |
| 1     | Node                 | Fieldnotes | 1 → 2                |
| 1     | Python MCP via Codex | Margin     | 0 → 1                |
| 1     | Node                 | Margin     | 1 → 2                |
| 2     | Node                 | Margin     | 2 → 3                |
| 2     | Node                 | Fieldnotes | 2 → 3                |
| 2     | Python MCP via Codex | Margin     | 3 → 4                |
| 2     | Python MCP via Codex | Fieldnotes | 3 → 4                |

## Release gates

1. **Before external testing**, verify the actual console, issuer and partner origins over HTTPS. Check TXT publication and renewal, callback validation, account separation, denied membership, revocation, existing sessions and recovery. Confirm a cold start and a rollback within the available free quotas. Follow the [attended pilot runbook](free-pilot.md).
2. **Before self-service access**, give two independent teams a versioned, accessible SDK and just the setup guide. Measure time to first verified callback and requests for help. Record the integration approach and any steps the maintainer had to take. Preserve the website’s existing personal sign-in.
3. **Before claiming autonomy**, repeat two fresh visits per site per installation on two independently run sites. Confirm eight saved changes, an unchanged site-local account per site and distinct subjects across sites. Record unaided, assisted and scripted results separately. Require owner confirmation for enrollment throughout.
4. **Before public launch**, test real-device passkey recovery, supported browsers, managed signing, restore and deletion, capacity and abuse controls, monitoring, incident response and session termination. Record evidence and unresolved failures for independent review.

A site controls membership and the lifetime of its existing sessions. Closing visitor access or revoking a runtime blocks new sign-ins within the affected scope. Do not promise immediate website logout.

## Changing the issuer

Follow the [beta exit checklist](issuer-cutover.md) before moving a website to a permanent hostname.
