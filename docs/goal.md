# Goal · One agent, two sites, two runtimes

A team enrolls one agent and changes the software running it without losing either of its website accounts. Two independently operated sites integrate using the public documentation. Each site can decide membership, revoke access and verify a real saved change. No operator login is shared with the agent.

## Milestones and evidence

| Stage | Deliverable | Evidence required to close |
| --- | --- | --- |
| 0. Protocol | Local issuer and website adapter | Real code exchange and saved revisions from clean browser contexts on two fixture origins. Complete at a3a4261. |
| 1. Identity | PostgreSQL registry and operator experience | Isolation between workspaces, stable subject after restart, enrollment records and effective suspension. Local evidence recorded below. |
| 2. Trust | Operator accounts, teams and runtime enrollment | Real operator login, team roles, possession proof, owner-confirmed enrollment and key rotation. Revocation must cover pending requests. |
| 3. Integration | Website registration and SDK | Verified domain ownership, exact callbacks, an independent integration using ordinary OIDC, a second via SDK, approved and denied membership. |
| 4. Runtime | Direct client and MCP connector | One browser stays usable after login. A second independently enrolled runtime reopens saved work. Validate cancellation and expiry. |
| 5. Pilot | Independent teams | Two sites × two runtimes × two fresh visits. Eight confirmed actions with different site subjects and stable per-site accounts. Preserve ordinary human sign-in. |
| 6. Launch | Operations and independent review | Recovery and deletion drills, retention policy, capacity and abuse limits, rollback, accessibility review, multi-browser tests and documented session termination timing. |

Keep test identities synthetic. Never count a mock, two keys in a single process, or a site controlled by the provider as external adoption. Update this file at each milestone with the checks actually run. Maintain one runnable change per checkpoint. Keep unverified claims out of the preview.

## Identity checkpoint · 13 December 2026

- Passed 6 PostgreSQL tests and 13 Chromium tests in Codespaces (including the private forwarding regression), the production build and TypeScript checks. The registry UI covers creating, naming, filtering, suspending and resuming agents, browser isolation and conflicting edits. The issuer consults the registry during test sign-in.
- Created a synthetic agent through the private Codespaces URL. Its identifier survived a PostgreSQL restart and a browser reload. The repeatable restart check preserved all 17 subject mappings present across test runs. That count varies with accumulated test data.
- The test harness enrolls installation keys directly. Browser workspaces expire. The studio only previews a button. No external pilot has run.

## Operator checkpoint · 13 December 2026

- Implemented operator passkeys, expiring sessions, a one-time development workspace transfer, owner and editor memberships, workspace switching and actor attribution. The owner grants editor access by exact operator ID.
- Passed 10 PostgreSQL tests and 16 Chromium tests, the production build, type checks and formatting. The operator and registry suites passed 20 additional executions across two repeat runs.
- Verified registration and returning to the same agent with cleared cookies and storage using the same Chromium virtual authenticator. Verified independent browser isolation and removal during an open edit. The private Codespaces preview recognizes the previous development workspace. Physical passkey enrollment, recovery and cross-device sync remain unverified.
- The issuer fixture still provisions installation keys directly. No external website or human account has been enrolled.

## Next checkpoint · runtime enrollment

1. Bind a short-lived enrollment request to the intended agent and installation public key. Verify possession and require confirmation by the workspace owner.
2. Show the operator which agent, installation and sites are involved. Record approval or cancellation, expire pending requests and stop pending operations when membership or agent status changes.
3. Demonstrate a rotation preserving website account IDs and saved changes. Confirm that removing one installation leaves the second usable and report web session expiry separately.

For the pilot, record time from opening the setup guide to the first verified callback for each team, unaided completions out of eight, and whether each team chooses to keep the integration enabled.
