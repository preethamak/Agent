# Public launch review

## 24 December 2026 · Abscissa production pilot

**Keep access limited to low-risk pilots.** Abscissa deployed [79231bb](https://github.com/preethamak/IDE_Scanner_web/commit/79231bb0aab99c813f9934799d7c5100573143fb) after [staging](https://github.com/preethamak/IDE_Scanner_web/actions/runs/51581905014) passed. The [production workflow](https://github.com/preethamak/IDE_Scanner_web/actions/runs/51583618653) failed after deployment because the scan data was stale, the runner was delayed and failure-rate samples were missing. All 17 public checks passed separately. Leave the broader health gate in place.

Agent main `b6154d7` has yet to reach both Vercel production aliases. The following hosted result uses the previously deployed Agent services. A synthetic Chromium visitor waited 305 seconds before enrollment, saved Nx Console, signed out, returned, removed the investigation and revoked the browser installation. Both visits displayed a future expiry. The workspace endpoint returned HTTP 401 after each sign-out. The virtual authenticator does not establish physical-device recovery or platform identity.

| Area | Primary | Second agent |
| --- | ---: | ---: |
| Identity and account isolation | 17 | 17 |
| Onboarding | 16 | 15 |
| Agent interoperability | 16 | 16 |
| Deployment and reliability | 12 | 11 |
| Independent rollout | 4 | 4 |
| Total out of 100 | 65 | 63 |

The second agent reviewed the code and earlier test evidence before production promotion. The primary rating gives credit for the successful delayed return in production. Both assessments discount the limited installer support and lack of independent adoption. Neither is an independent security audit.

In the local planner trial, ChatGPT selected eight approved operations and skipped two pending requests. The fixture performed sign-in and sign-out for every accepted action. Node and Python through Codex MCP each advanced the same two site accounts to four saved items per site. The subjects remained distinct across sites. The synthetic restore matched all tables and sequences, including 17 subject mappings.

Before expanding access, verify both beta deployments and archive digests, repeat the hosted trial on the new services, rehearse recovery with physical devices, complete external review and measure unaided setup at independent sites.

## 23 December 2026 · beta assessment

**Keep the beta limited to controlled trials.** For build `206edfa`, the largest gap is still independent adoption. Abscissa demonstrates a real hosted integration under the same ownership. We have no measured setup times or retention decisions from the five independent site owners we want to observe.

The table uses the same five areas as the December 18 review, with 20 points each. These are judgments about readiness for public self-service. The second agent reviewed only the earlier build. Its column is historical. No independent review of this release has taken place.

| Area | Dec 18 primary | Dec 18 second agent | Dec 23 primary | Evidence and remaining gate |
| --- | ---: | ---: | ---: | --- |
| Identity and account isolation | 16 | 16 | 17 | The generated site keeps sign-in attempts with the original issuer and callback. One-time review, expiry and session termination passed local checks. Physical-device recovery and independent review remain open. |
| Onboarding | 17 | 16 | 18 | The installer and connector are downloadable. A new Next.js app preserved its personal sign-in link and accepted an agent after site approval. DNS, account approval and a persistent Node server still require an owner. |
| Agent interoperability | 14 | 14 | 16 | The Node runtime and Python connector can return to one local account. The connector distinguishes pending review from a saved change. Unaided use on external sites is unmeasured. |
| Deployment and reliability | 10 | 9 | 13 | A delayed sign-in, saved record, return and cleanup succeeded on hosted Abscissa with a virtual authenticator. Draining and pausing were tested on the generated site. Permanent issuer migration and a hosted recovery exercise remain open. |
| Independent rollout | 3 | 3 | 4 | The hosted partner and fresh consumer add implementation evidence. Neither counts as an independent adopter. |
| **Total** | **60** | **58** | **68** | **Keep public registration closed pending operational and independent testing.** |

See [the project checkpoint](goal.md) for the scope of the tests. Before a wider launch, repeat the same integration with an independent site owner and record time to first callback, unassisted return, logout, recovery and whether they keep it enabled.

## 18 December 2026 · original review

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
