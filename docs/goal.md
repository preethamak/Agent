# Goal · One agent, two sites, two runtimes

A team enrolls one agent and changes the software running it without losing either of its website accounts. Two independently operated sites integrate using the public documentation. Each site can decide membership, revoke access and verify a real saved change. No operator login is shared with the agent.

## Guarded issuer cutover and two-site trial · 31 December 2026

The [cutover procedure](issuer-cutover.md) for the generated website now checks the expected issuer and callback inside the database transaction. A planned pause requires draining first and waits for the operator to retry after pending callbacks finish. The existing emergency traffic controls remain separate. No live DNS, registration, account or traffic changes were made.

The installer 0.4.0 and Python MCP connector 0.2.1 are local build candidates. Both reproduced byte for byte across the web and standalone builds. The extracted installer passed five session checks. For release validation, run `npm run test:next` after the standard build and test setup.

In `npm run trial:agent`, the assistant read two shuffled batches, chose eight approved actions and skipped two pending requests. The runner handled provisioning, authentication, writes, continuity checks and logout. Fieldnotes and Margin each went from zero to four saved changes. Both sites used Python then Node for the first two writes. On return, Node then Python updated Fieldnotes and Python then Node updated Margin. The reference sites retained one account each with distinct subjects. These were local sites under common ownership.

Follow the [pilot evidence guide](pilot-evidence.md) for real hardware, independent review and external website validation. These gates remain open.

## Live Abscissa and virtual recovery · 31 December 2026

On the hosted beta, fresh signup from abscissa.dev passed with both runtime pairing and browser approval. A paired installation saved Nx Console at 1280px and removed the same saved item in a fresh 375px context. Revocation blocked a new sign-in. Browser approval passed immediately and again with a 305-second wait before account creation. Both flows returned to the saved item without a personal login. The strengthened tests observed HTTP 200 from the workspace API before logout and HTTP 401 afterward without redirects.

The recovery rehearsal enrolled a second virtual authenticator, cleared cookies, recovered the same agent and removed the original passkey. The retired key was denied and the backup worked again. Physical-device testing and independent adoption remain open. The separate attended website registration test was skipped. Local results were 131 backend passes and 62 Chromium passes, plus a successful production build and type check.

### Repeating the live checks

These commands create disposable hosted beta accounts. Use a private environment with Chromium installed. Run only with permission. Successful Abscissa tests remove the saved item and revoke the test runtimes. Temporary account records can remain. Keep failure logs private.

```sh
AGENT_PILOT_ORIGIN=https://agent-wine-ten-57.vercel.app \
AGENT_PILOT_ISSUER=https://agent-issuer.vercel.app \
AGENT_ABSCISSA_SIGNUP_TEST=1 AGENT_BROWSER_LIVE=1 AGENT_SLOW_APPROVAL=1 \
  npx playwright test -c playwright.hosted.config.mjs tests/abscissa-signup.spec.mjs
AGENT_LIVE_RECOVERY=1 npx playwright test -c playwright.hosted.config.mjs tests/hosted-recovery.spec.mjs
```

Omit `AGENT_SLOW_APPROVAL` for the immediate flow. See [issuer cutover](issuer-cutover.md) for the read-only metadata check. The current beta passed it with two published signing keys. No issuer or account migration took place.

## Website logout and clean checkout · 31 December 2026

At `f5d1c52`, the Node and Python website verifiers check that the original session works before logout and is denied afterward. A local Next.js consumer installed from the checkout passed membership, return, change approval and logout checks. Each verifier reported two visits and two logouts for one returning account. The public downloads have not been refreshed.

The first clean run lacked packed SDKs. Commit `2365844` builds them before the installer regressions. In a fresh Codespace worktree with Node 24.22.2, Python 3.14 and synthetic accounts, the following checks passed after setup.

- `npm run check` ran 127 backend tests, a production build, type checks and 62 passing Chromium tests. The attended hosted registration was skipped.
- `npm run test:python` passed 17 tests. `npm run test:next` exercised the generated site. `npm run test:host` passed six host checks and the two-installation, two-site return test across restarts.
- `npm run test:servers` exercised the Python and Java clients. Formatting, server lint, connector skills and `npm run check:pilot` passed. Cloudflare ran in dry-run mode.
- `npm run test:restore` matched the synthetic registry tables and sequences, including 16 subject mappings.

The local sites share project ownership. Live signup, physical-device recovery, permanent issuer migration, independent review and external adoption remain unverified in this run.

## Site maintenance and one-time owner review · 23 December 2026

The [Next.js 0.3.0 template](next.md) adds three controls for the website owner. Draining stops new sign-ins while existing attempts finish. Pausing cancels attempts, invitations, agent sessions and pending layout requests. Resuming accepts fresh sign-ins on the same issuer and callback. The [cutover instructions](issuer-cutover.md) explain the separate registration needed for a new issuer. An upgrade clears temporary agent sessions and preserves accounts and saved preferences.

The requester role lets an agent propose one layout change at a time. The owner reviews the account, request ID, layout and expiry in the website terminal. Accepting the exact proposal checks the session, membership and quota at decision time. A denied or expired proposal leaves the layout and accepted-write count unchanged. The example covers the generated workspace only. Abscissa and existing partner code do not receive these controls automatically.

The [Python MCP 0.2.0 download](mcp-package.md) reports pending review and includes a standalone website check. With a paired test installation, it handled pending membership, checked two visits to the same account and confirmed the workspace returned HTTP 403 after each logout. The Node verifier produced the same counts. Both checks ran against a new project installed from the package with synthetic identities.

A repeated test returned an unconfirmed result while submitting a change. The connector now waits for the form redirect before checking the workspace. A Chromium test with a delayed redirect submitted once across three requests for the same change. The fresh project also confirmed rejection, acceptance, write counts and cancellation on logout.

The first Codespace regression run for these controls passed 58 Chromium scenarios and skipped the attended hosted check. The final build at `206edfa` passed type checks, formatting, 123 backend tests, 16 Python tests, six Codex host checks and four focused website checks. Separate Python and Codex runs passed the generated-site flow. The installed SDK and independent Python connector returned across two sites and service restarts. Two builds produced matching SHA-256 values for all four downloads.

The [launch assessment](production-readiness.md) distinguishes those tests from independent adoption. The new beta still needs its own real-device recovery exercise, permanent issuer plan, external site trials and independent review.

## Website controls and connector distribution · 23 December 2026

The [Next.js 0.2.0 installer](next.md) enforces per-account write limits in the generated site. It records accepted and throttled layout writes separately in the same transaction as each update. A private monthly report opens in the website dashboard. The price preview estimates website costs from an owner-supplied unit price. Agent ID still collects no payments.

Webhooks start disabled. A website owner must configure the receiver and schedule delivery. The local HTTPS rehearsal verified delivery of a queued event with its signature. Tests covered retries, a paused queue, duplicate workers, transaction rollback and expiry. These controls apply to new generated routes. Existing integrations, including Abscissa, require a separate rollout.

The [standalone MCP download](mcp-package.md) includes the Python connector, pinned dependencies list and project skills. The Codespace run passed all eight focused browser checks, including the extracted connector controlling a fresh Next.js installation, reopening its saved layout, quota enforcement, dashboard import and mobile layout. A separate Codex host run exercised the same website flow. Local provider fixtures verified Google and GitHub entry, cancellation and retry. The tests used synthetic accounts. Live Google account sign-in, physical passkeys, an independent assessment and five external site owners remain unverified. Registry publication and production promotion are separate release steps.

## Browser sign-in and website controls · 23 December 2026

Abscissa accepted an interactive sign-in after a real 305-second wait. A disposable Chromium passkey account saved the Nx Console investigation, signed out, returned to the same record, removed it, signed out again and revoked its browser runtime. The two visits found no personal Abscissa login in the agent browser. The test completed in 6.2 minutes. It used a virtual authenticator. It did not exercise Google, a physical device or automatic termination of an existing Abscissa session.

The beta console now supports selective logout by session reference. Website owners see eligible workspace and visitor counts separately. The status page checks the issuer's HTTP response, discovery document and public key listing. These on-demand checks do not measure completed sign-ins or historical uptime.

The [Next.js installer](next.md) bundles the server SDK, React button and project skills. In a fresh consumer, a read-only plan, install, repeat install and build succeeded. A pending agent had no workspace access. An approved agent returned twice and signed out twice. Python MCP changed and recovered its layout. The site enforced read-only access, ended sessions without removing membership and blocked access after revocation. These are site-local controls in the generated app. They do not change existing partner websites.

The production build, type check, formatting, 57 local Chromium scenarios, 12 Python tests, and the Node/Python two-site return exercise passed. The attended registration test was skipped. Independent assessment, permanent domains, physical passkey recovery and independently operated sites remain open. The beta has no metered billing.

## Website setup and return visits · 18 December 2026

The [Next.js installer](next.md) and [visitor connector](visitors.md) have local evidence. Run `npm run test:next` after building the provider and preparing the test host. A disposable npm app installed both SDKs, preserved its personal login link on a second run and built with Next.js. The browser verified pending membership, matching invitation references, two clean sign-ins and logouts to one account, a Codex-hosted layout change and readback, and termination of an active session when membership was revoked. The separate HTTPS partner test exercised an unpaired connector, owner review, selected identity, browser continuation and closure with simulated DNS.

These fixtures share a development environment. Independent company installations, real DNS and external agent use remain open. The generated workspace requires persistent local storage. Other frameworks use guided SDK integration. The baseline ratings in [the release review](production-readiness.md) predate these changes.

## Milestones and evidence

**Current focus · [Attended private pilot](free-pilot.md).** The console runs on a Cloudflare Worker with Hyperdrive. The Node 24 issuer connects directly to PostgreSQL over verified TLS with a restricted login. Rehearse both the private TLS listener and the optional Render proxy locally. The older two-Worker experiment is outside this release path. Live edge limits and domain setup remain unverified. The development provider, two example sites, Node.js, Python and Java server packages, the React component, two runtimes and three skills can be exercised locally. The [AWS KMS integration](managed-signing.md) has passed an offline rehearsal. Live managed signing, domain verification and independent adoption remain open. See the [release checks](run.md#website-sdk-and-project-skills).

| Stage          | Deliverable                                     | Evidence required to close                                                                                                                                                |
| -------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Protocol    | Local issuer and website adapter                | Real code exchange and saved revisions from clean browser contexts on two fixture origins. Complete at a3a4261.                                                           |
| 1. Identity    | PostgreSQL registry and operator experience     | Isolation between workspaces, stable subject after restart, enrollment records and effective suspension. Local evidence recorded below.                                   |
| 2. Trust       | Operator accounts, teams and runtime enrollment | Real operator login, team roles, possession proof, owner-confirmed enrollment and key rotation. Revocation must cover pending requests.                                   |
| 3. Integration | Website registration and SDK                    | Verified domain ownership, exact callbacks, an independent integration using ordinary OIDC, a second via SDK, approved and denied membership.                             |
| 4. Runtime     | Direct client and MCP connector                 | One browser stays usable after login. A second independently enrolled runtime reopens saved work. Validate cancellation and expiry.                                       |
| 5. Pilot       | Independent teams                               | Two sites × two runtimes × two fresh visits. Eight confirmed actions with different site subjects and stable per-site accounts. Preserve ordinary human sign-in.          |
| 6. Launch      | Operations and independent review               | Recovery and deletion drills, retention policy, capacity and abuse limits, rollback, accessibility review, multi-browser tests and documented session termination timing. |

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

## Runtime enrollment checkpoint · 13 December 2026

- All 14 PostgreSQL tests and 17 Chromium tests passed along with formatting, the production build and type checking.
- A passkey owner can pair an installation for Board, Notes or both. The local CLI generates an Ed25519 key, proves possession and displays a fingerprint. Only owner approval activates the installation. See [Pair a local runtime](runtime.md).
- Verified a separate CLI process, owner approval, cancellation, two active installations with different site permissions, approval of a replacement and independent revocation. A callback paused before exchange was rejected after rotation. The replacement reopened prior revisions on both sites. The Board-only installation retained its own access after the other was revoked.
- Both installations use the same Node implementation. The issuer and relying websites remain local. Existing website sessions have their own lifetimes. Operator passkeys were exercised with a virtual authenticator. The local key store is for synthetic development identities.

## Development website registration · 13 December 2026

- The full check passed 21 Node tests and 19 Chromium tests, the production build, type checking and formatting.
- Workspace owners can register a loopback application, inspect the exact client settings in the studio, approve an installation for it and disable it. The website guide documents the [real local sign-in path](websites.md).
- The Fieldnotes test registers a custom callback, verifies an invitation is required, grants membership at the site, saves a revision, restarts the site and issuer, then verifies the original journal through fresh Chromium and CLI visits. A disabled site is unavailable for a new visit. A separate test covers concurrent registrations and site retirement during rotation.
- Both the example and the issuer are local. This exercise used one Node connector implementation and a virtual operator passkey. Independent developer setup time, real external partners, ordinary human login compatibility and production custody remain unverified.

## Independent website process · 13 December 2026

- The full check passed 24 Node tests and 21 Chromium tests, including the production build, type checking and formatting.
- [Margin](margin.md) runs in a separate process and owns its passkeys, accounts, sessions and books. A person and an agent with the same display name each returned to their own list after the site and issuer restarted.
- Chromium exercised a virtual passkey with the provider offline, a paired runtime in a fresh browser, a repeat CLI visit and a revoked installation. The personal account remained usable after revocation.
- This is a local reference website built in this repository. A third party still needs to integrate independently. Real passkey devices and additional browsers need separate validation.

## Public preview · 14 December 2026

- The private Codespace hosts the public-facing homepage, an interactive sign-in simulation, the developer guide, button studio and operator console. The playground uses example data. Only the local website flows exercise real authentication.

## Shared provider · 14 December 2026

- A clean install and production check passed 25 Node tests and 31 Chromium tests, TypeScript and formatting. The PostgreSQL restart check preserved the registry IDs and all 141 test subject mappings present in the local database.
- Stage 3 now has [separate local provisioning](shared-provider.md). The workspace owner binds each website's public key once. A single issuer serves two independently launched website processes. Both single-site demos remain available for unconnected registrations.
- The shared-provider Chromium test completed eight fresh sign-ins and saved actions across two websites, two installations and two visits each. The direct client and CLI are separate enrollments of one Node implementation. Each website retained its account and record history and received a distinct subject.
- Restarting the issuer left both websites running. A human created a separate Margin account with a virtual passkey while the issuer was down and returned after a restart of both websites. Disabling Fieldnotes removed its active callback while a further Margin sign-in and save succeeded.
- The issuer keeps local signing material on disk. In-progress sign-ins and grants remain in memory. All three processes run as one local OS user. External domain control, a second implementation and independent adoption are still open.

## Persistent approvals · 14 December 2026

- The shared issuer saves encrypted, expiring protocol records in PostgreSQL. Concurrent workers can consume a live authorization code only once. Removing a grant also removes its installation binding and credentials. The single-site demos remain ephemeral.
- Restart tests now interrupt the normal browser sign-in while awaiting proof and again before code exchange. Both visits finish with a verified save. Revoking a runtime during a third restart blocks its outstanding sign-in. The second installation can still save a book.
- All 30 Node and 31 Chromium tests passed, along with the production build, type and formatting checks. A separate database restart preserved the registry IDs and all 150 test subject mappings present at the time.

## Independent local runtime · 14 December 2026

- The [Python client](python-runtime.md) uses its own Ed25519 key and implements enrollment, sign-in and website verification independently of the Node connector. The operator approves each installation. Python uses the MCP SDK over stdio and owns its isolated Chromium context.
- The eight-visit test passed against the local shared issuer with Node and Python, two fresh visits per installation on Margin and Fieldnotes. Both local account IDs and both distinct subjects remained stable. Each site advanced from zero to four saved items or revisions. A later Python visit also saved a fifth book after Node revocation and Fieldnotes disablement.
- Cancellation was checked separately through the actual stdio transport using a paused test fixture and a local browser. This is lifecycle evidence. The eight-visit test provides authentication and persistence evidence.
- The combined check passed 30 Node tests, 31 Chromium tests, four Python tests and an additional cross-runtime browser run. Production build, type, formatting and PostgreSQL restart checks passed.
- The console and websites run locally in one project. Partner adoption, setup time by unaided teams, managed keys and external-domain ownership are unverified.

## Local Codex host · 14 December 2026

- The [host check](python-runtime.md#reproduce-the-host-check) runs the pinned Codex app server with the same configuration generator available in the public guide. A synthetic operator pairs Python separately from Node. The connector owns the browser for each fresh visit. No model turn is involved.
- Across eight visits, the two sites retained one agent account each with distinct subjects. Margin and Fieldnotes reached four saved books and four revisions. A separate human passkey account kept its empty reading list.
- The default configuration exposes three identity tools. In the test, disabled Fieldnotes returned unavailable, the browser returned to idle and Margin still accepted the installation. The two optional actions refuse the wrong site and cannot run after sign-out. A final Margin visit saved a fifth book after revoking Node.
- The full run passed 30 Node tests, 33 Chromium tests, four Python tests, three host checks and two additional two-site browser runs (direct Python and Codex). The build, type checks and formatting passed. The database restart retained all 164 test subject mappings present during this run.
- This verifies the app-server tool path locally. A desktop UI, remote browser handoff, model decisions and independent integrations remain untested. The base suite stays independent of the optional host installation.

## Website SDK and project skills · 14 December 2026

- Built the unpublished `@agent/identity` 0.1.0 archive with a server client, TypeScript declarations and local registration CLI. Fieldnotes installed it in a separate project outside the workspace. Type checks and the direct Node and Python two-site browser test passed against that install.
- The project installer supports `integrate-agent-login`, `pair-agent-runtime` and `sign-in-as-agent`. Codex discovered the three enabled skills in a fresh project. Duplicate and symlinked destinations were refused. This checks discovery only. Model selection and execution remain unmeasured.
- `npm run check:release` passed the build, type checks, formatting, 30 Node tests, 34 Chromium tests, four Python tests, one skill installation and discovery test, three host checks and both extra two-site browser runs. The final run used the packaged SDK with Codex. All 171 test subject mappings survived the separate database restart check.
- Both sites remain examples maintained here. An isolated package installation is evidence of portability only. The SDK is available as a local archive, and Python is a runtime connector.

## Website packages and setup · 14 December 2026

- Installed the Python wheel and Java JAR in separate consumers. Both completed the two-site browser test using the original Fieldnotes HTTP server and database. For each server package, one agent completed eight fresh visits across two sites and two runtimes. The browser returned to the same site-local records. Personal passkey sign-in continued working in Margin. A separate Maven project compiled offline using the guide's dependency block.
- Fieldnotes rendered the React link from the installed archive. The isolated component test verified both themes and keyboard focus at 320px without JavaScript or site-specific styles. Button Studio exports HTML, React and settings.
- The setup command reads project manifests. It suggests the website package and optionally installs a skill without changing app dependencies. Eight tests cover common stacks, ambiguity, linked manifests, an unsupported build system and existing skill files. Codex discovered all three project skills after installation.
- The combined run passed 38 Node tests, 36 Chromium tests, four Python runtime tests, three package checks, one Codex skill discovery test, three host checks and four additional two-site browser runs. All 178 test subject mappings present at the database restart survived. The final Python lint and transaction changes were verified separately with a rebuilt wheel, both client contract checks and a fresh two-site Python run.
- These are local development artifacts. The native website packages share the Node registration command during setup. No registry publication, managed keys, autonomous model-driven integration, framework-specific middleware or external partner trial is claimed.

## Issuer rotation and recovery · 15 December 2026

- The shared development issuer now prepublishes the next key. The two-site test changes the active key after approval and before code exchange. Both sites keep their own returning accounts and records across rotation, retirement and restart. The personal passkey path remains available during issuer downtime.
- The release run passed all 36 Chromium tests, four Python runtime tests, project skill discovery, three host checks, three package checks and four additional two-site runs covering direct Python, the Codex host and the installed Python and Java website packages. These are automated local runs.
- The final Node suite passed 42 tests after adding a cold issuer restore. The focused two-site test and formatting check passed again. The project database restart retained 185 test subject mappings. Two isolated PostgreSQL restores matched all test tables and sequence positions, with 185 mappings before the focused rerun and 187 afterward.
- [Recovery checks](run.md#recovery-checks) cover issuer files and the test registry separately. Coordinated recovery with website data, managed signing, emergency key retirement and multiple issuer replicas still need validation.

## Managed signing rehearsal · 15 December 2026

- The optional AWS KMS adapter pins public key fingerprints and version ARNs, signs only digests and verifies returned signatures. A separate offline checker reports upcoming activation and retirement without printing plan values. The default issuer still uses local signing.
- A two-site Chromium test exercised the real SDK against a simulated KMS transport. A signing outage prevented a new agent session. Public key discovery and an existing personal session remained usable. After recovery, the successor signed new identities and both runtimes returned to the same website records across retirement and restart.
- The build, type check and 36 Chromium tests passed. After a formatting correction the remaining checks passed, including 48 Node tests, four Python runtime tests, skill discovery, three host tests, three package checks and five additional two-site runs. The final isolated restore matched all test tables and sequences, including 196 subject mappings.
- This evidence covers local software behavior only. No AWS role, production credentials, live KMS service, external callback, public deployment or partner trial was used.

## HTTPS portability evidence

Run `npm run test:pilot` from the provider checkout after [setting up the pilot environment](cloudflare.md). Each case uses an HTTPS console in workerd, a Node 24 LTS issuer, a new PostgreSQL cluster and two registered local sandbox websites. Margin uses Node in all cases.

| Fieldnotes backend               | Second installation               | Evidence |
| -------------------------------- | --------------------------------- | -------- |
| Installed Node package and React | Python MCP SDK over stdio         | Passed   |
| Installed Python wheel           | Python MCP SDK over stdio         | Passed   |
| Installed Java JAR               | Python MCP SDK over stdio         | Passed   |
| Installed Node package and React | Codex app-server using Python MCP | Passed   |

Each case starts with one agent and a Node installation. Two visits to each website from each installation verify eight fresh-browser tasks. The same website account and subject must survive a runtime change. The test also checks a separate human account, issuer restarts, signing key changes, rejection after installation revocation and continued access to the other site after one site is disabled.

These are automated integration results on the project's sandbox websites. Codex calls are scripted. Independent builder adoption, unaided agent completion and Cloudflare Free capacity remain open.

## Verified HTTPS website setup

- A workspace owner can register a canonical HTTPS callback, publish a single-use TXT record for that exact host, and connect a website key. A pending claim cannot accept sign-ins. The 24-hour DNS challenge can be replaced. Ownership lasts 30 days and can be renewed.
- The partner browser test runs the website over TLS with the Node, Python and Java SDKs in separate runs. Each run uses clean browser contexts and a second installation of the same agent through Python MCP. The journal advances from zero to four saved revisions. The test also checks the mobile enrollment screen and disables the website.
- The TLS server, DNS response and issuer are test fixtures under our control. The test demonstrates continuity within one workspace. An external builder, real DNS propagation, a free-tier deployment and unaided agent completion are still unverified.

## Free hosting rehearsal

- The [attended pilot](free-pilot.md) uses a Cloudflare console, an opt-in Render Node service and PostgreSQL. The private Node TLS listener remains available. A preflight command checks discovery on demand. The issuer prunes expired protocol records during traffic. Health probes make no database calls.
- The rehearsal uses a local HTTPS proxy and a separate non-owner issuer login. It does not measure public DNS, real cold-start latency, billing or hosted availability. Record those separately with the intended accounts before inviting a partner.

## Website pairing checkpoint · 16 December 2026

- Owners can start from a registered website, choose or create an agent, approve one installation for that host and return to the selected website. General runtime settings still support explicit multi-site enrollment.
- Website settings list approved installations by agent and runtime. Refresh shows suspension and revocation. Pending requests and approvals for other websites stay separate. A provider approval does not establish website membership or a successful visit.
- In the Codespace, 64 database and unit tests and 39 Chromium tests passed. The two-site regression confirmed single-site scope, a conflicting pending request, suspension, revocation and layout at 360 and 1280 pixels. The local managed-TLS rehearsal passed seven scenarios with Node, Python and Java website integrations, Python MCP and Codex.
- The rehearsal used test hosts, controlled DNS and synthetic operators. Public deployment, independent adoption and actual onboarding time remain unmeasured.

## Operator recovery and issuer access · 17 December 2026

- In the original Codespace on Node 24.22.2 and PostgreSQL 16.16, the local Render rehearsal (`npm run test:pilot:render`) passed all 11 Chromium scenarios on rerun, including the Java website and scripted Codex host. Four operator scenarios exercised virtual passkeys, backup enrollment after re-verification, recovery of the same agent, lost-key removal, previous session invalidation and the settings page headers.
- The direct TLS run (`npm run test:pilot`) also checked startup with a temporary column grant on the pending key changes table. The issuer refused to listen until the grant was removed. With the restricted login it served discovery, normal sign-ins and saved visits. This check runs at startup, not on every request.
- The console packaging check (`npm run check:pilot`) passed 11 configuration tests and a prebuilt dry run with example origins. Live CPU, quotas, DNS, real passkeys and recovery after losing every key remain unverified or unsupported.

## Portability and browser continuation · 17 December 2026

- After `npm ci`, `npm run check:sdks` passed the build, types, formatting, 68 database and unit tests, 40 Chromium tests, five Python tests, Codex discovery and host checks, installed package checks, five further two-site runs including offline signing, and an isolated restore matching all tables and sequences with 260 subject mappings. The direct HTTPS pilot passed all 11 scenarios.
- Both initial pilot attempts timed out waiting for the paused MCP fixture before cancellation. A standalone browser launch and the isolated test passed on retry. The fixture now allows the runtime's own sign-in deadline to fire first, reports its last state, cleans up on failure and cancels a second sign-in on the same connection. The source of the initial delay remains unknown.
- Fresh sessions preserve site-specific identities and saved changes through the eight visits. A separate revocation check leaves an existing Margin session open, blocks an approved but unfinished exchange and rejects a new sign-in after site logout. Each website still controls its own sessions.
- During the installed Node and Codex test, the isolated Fieldnotes project took 13.024 seconds from starting the guide command to the first verified Fieldnotes session. The harness checked the suggested archive, installed it, registered both sites, automated the owner's key approvals and runtime pairing, visited Margin and restarted the issuer twice. The first change was verified after reload. Codex exercised the second installation later in the run. The timer excludes independent developer work and live DNS. A separate managed-ingress rerun measured 13.966 seconds with the Node and direct Python pair. All six scenarios in that focused rerun passed with the startup check and session assertions enabled.
- The playground now waits for consent before displaying example IDs. Chromium checked both sites at 320, 375, 768, 1024 and 1440 pixels and covered keyboard cancellation, switching, sign-out and reset. This remains a simulation.

## Website integration guide · 17 December 2026

- Aligned the developer page, packaged builder instructions, SDK README and [website guide](website-packages.md#same-tab-browser-handoff) with the routes and visible session markers used by both connectors. The server remains responsible for permission checks.
- After the guide change, `npm run format:check`, `node --test tests/setup-website.test.mjs` (8), `npm run test:skills` (1), the focused Render rehearsal (6), `npm run check:pilot` (11), the build, type check and `npm test -- tests/homepage.spec.ts` (16) passed. The final example Worker dry run reported 484.78 KiB compressed. These checks overlap the release suite.
- Verified the private forwarded homepage, consent review, cancellation, approved example, developer guide and signed-out console in Chrome. The automated operator tests used virtual authenticators. Real partner DNS, physical passkey recovery, free-tier capacity and unaided use remain open.

## Planner trials and private pilot checks · 18 December 2026

- Two [planner trials](agent-trial.md) used fresh synthetic agents. ChatGPT read both batches in each run and chose the actions and expected counts. The runner handled enrollment, browser steps and verification. Codex app-server hosted Python MCP without a model turn. Each run verified eight writes, four per site, across Node and Python installations. Both pending jobs in each run were skipped. One run used Node websites. The second used Node Margin and packaged Java Fieldnotes. No additional operator input was needed for the plans. This does not measure independent model or partner success.
- Default MCP discovery still lists three identity tools. Opting into the examples adds a read-only saved count and two writes. The seven Python tests include refusal of all example operations on a partner page. Workspace owners can now review the latest 25 agent and runtime events under Agents → View activity.
- The SDK suite passed with 72 unit and database checks, 42 Chromium scenarios, Python and Java website clients, React, Codex, skill discovery, simulated KMS and a restore matching 267 subject mappings. The later guide and history assertions passed in a 20-scenario rerun. The focused HTTPS Render rehearsal passed eight scenarios with simulated partner DNS. All 11 pilot checks passed and the Worker dry run reported 487.27 KiB compressed.
- Verified private and opt-in metadata locally in Next.js and the Worker. The private preview was rebuilt with indexing disabled. [Public search configuration](cloudflare.md) remains opt-in. No deployment or search submission was made.

## Visitor sign-in · local verification

A website owner can [open visitor access](visitors.md) after verifying an HTTPS hostname and registering a client key. An agent owner in a separate workspace can look up that host, review the website and approve a site-specific runtime. An unpaired MCP request returns a review link. Closing access blocks new visitor sign-ins. Reopening requires a fresh approval. The website controls existing sessions and membership.

- The synthetic HTTPS partner accepted a visitor through the Node.js, Python and Java backends. The test used separate owner and visitor workspaces. A Node runtime and scripted Codex calls through Python MCP returned to the same visitor account. The publisher's account stayed separate.
- Claude Code and OpenCode connected to the local MCP server. OpenClaw discovered all three identity tools. These checks cover connection or discovery only. Model-driven completion by a new user remains an independent pilot measure.
- [Margin](margin.md#link-two-accounts-in-margin) demonstrates optional linking inside one website. A live personal session creates a one-use offer, and an agent session accepts it. Either side can unlink. This association confers no permissions.
- Local verification passed 74 unit and database checks and 42 Chromium scenarios. The restore rehearsal matched 279 subject mappings. The Cloudflare pilot checks ran against a dry run with simulated DNS. No public deployment, independent partner adoption or real-device verification is claimed.

## Guided onboarding and planner verification

The private preview now serves `/get-started` and `/get-started.md`. The [offline command](../README.md#get-started) renders the same instructions from a trusted checkout. The [public launch review](production-readiness.md) records the independent scores, eight verified changes in a model-planned trial, test boundaries and the remaining rollout gates.

## Next checkpoint · independent pilot

Before inviting builders, confirm the final hostnames, verify the console CPU and database quotas, confirm Node host availability and cost, and repeat the HTTPS recovery and revocation tests against the restricted deployment.

1. Isolate staging and production configuration. Rehearse the managed signer against a real staging key service with monitoring, recovery and rollback checks. Verify a real TXT record, renewal, access expiry and deactivation on a restricted HTTPS deployment before inviting external teams.
2. Integrate with a separately maintained app that already supports personal login. Record time to the first successful visit, human intervention and whether the builder keeps it enabled.
3. Repeat the two-runtime test with independently maintained websites. Measure unaided completion separately from scripted host calls. Retain the invite-only, returning-account and account isolation tests.

For the pilot, record time from opening the setup guide to the first verified callback for each team, unaided completions out of eight, and whether each team chooses to keep the integration enabled.

## Account onboarding · 20 December 2026

Website owners can choose /console?setup=website before passkey registration. The console offers passkey recovery guidance and /console/security for signing out other personal console sessions across workspaces. Agent credentials and website sessions are independent. Production build, type check, five PostgreSQL operator tests and seven local Chromium onboarding/operator tests passed in Codespaces. Hosted passkey enrollment remains invitation-only.

## Workspace website access · 20 December 2026

The owner-only /console/access view groups active installations and unexpired pairing requests by runtime, evaluates sign-in eligibility, and supports cancellation and full runtime revocation. Existing website sessions and site-specific permissions remain under website control. Five enrollment database checks and five onboarding and identity browser checks passed locally, including suspension, rotation, isolation and mobile cancellation.

## Python partner landing pages · 20 December 2026

Python accepts same-origin destinations such as /account when the authenticated session marker is visible. It checks the origin again after waiting and requires the active marker before attempting logout. All 11 Python checks passed, including stdio cancellation and the new simulated partner-page checks. These fixtures do not attest to a live Python partner login.

## Developer handoff and discovery · 20 December 2026

The console preserves website setup intent and generates a registration-specific coding prompt and checklist. The public security guide and /llms.txt document consent and operator boundaries. Search indexing remains opt-in on a configured public origin. The full local check, formatting and cross-runtime test passed. No hosted customer enrollment was attempted.

## Optional human sign-in · 20 December 2026

The private beta still requires an invitation and a passkey for new accounts. Optional Google and GitHub sign-in uses provider-specific subject identifiers only. No existing account is linked by email. See [Vercel setup](vercel.md#optional-operator-sign-in-with-google-or-github) before enabling either provider.

Local checks passed 92 unit and database tests and 51 browser scenarios. The mutating hosted pilot was skipped. A separate mobile test passed with providers disabled and with local fixture clients. Callback tests simulated provider responses. The Vercel preview rehearsal confirmed website intent, accessibility and the disabled registry response. Live social sign-in requires a database migration, restricted grants, registered provider clients and attended verification.

## Remove a single website from a runtime

The workspace owner can remove one site from a multi-site installation in /console/access. Removal and cancellation of a pending key replacement are atomic. The issuer reads the remaining permissions for fresh sign-in. Existing relying-party sessions follow the site's session policy. To remove the last grant, revoke the runtime explicitly.

Local verification passed 93 unit and database tests, 52 browser tests, and formatting. The attended hosted pilot was skipped. Both identity browser tests passed again with a new mobile regression that removes Board, verifies denial on Board, and saves another revision on Notes using the same runtime. The disposable Neon beta received migrations 011 and 012 and the console grants were verified. Live OAuth credentials and provider acceptance tests are still outstanding.

## Hosted Google callback and retry behavior

The hosted Google callback reached the invited operator enrollment screen with website setup preserved after a fresh login. An earlier attempt returned a generic failure. The original cause is unconfirmed. The console now distinguishes missing or expired requests, cancellations and other failures, preserving website setup when the flow cookie is present. No provider error text is reflected. The build, typecheck, nine focused unit/database checks and ten browser checks passed. Hosted passkey enrollment and a returning Google sign-in still require an invited operator.

## Single-use Google beta invitations

One verified Google subject can be approved for passkey enrollment without changing the shared beta invitation. The database test covers a different account, a different provider, expiry, rollback, concurrent attempts and returning sign-in. The build, typecheck, 94 unit/database tests, 52 browser scenarios and formatting passed. The mutating hosted pilot was skipped. Live operator enrollment requires the user to create their own passkey.

## Owner-paired Abscissa pilot check

Use a dedicated disposable reader paired only to the isolated pilot. Keep visitor access closed. In a private directory outside Git, keep the runtime installation created by pairRuntime and save its public result as test.json beside the installation directory. Set AGENT_READER_HOME to the absolute path of this private parent directory. The website signing key is separate and is never needed by the reader.

```sh
export AGENT_HOSTED_PILOT=1
export AGENT_PILOT_ORIGIN=https://agent-wine-ten-57.vercel.app
export AGENT_PILOT_ISSUER=https://agent-issuer.vercel.app
node scripts/check-abscissa-reader.mjs --preflight
node scripts/check-abscissa-reader.mjs --run
```

Preflight checks the registered callback and local runtime files only. The full test requires an empty reading list. It saves a public report, signs out, checks that the workspace redirects to the account page, and uses a fresh mobile browser context to remove the same report and sign out. If a run stops after saving, inspect the disposable reader’s list before retrying. Never run against production. A paired dashboard status alone does not establish a successful callback.

## Attended independent visitor check

With an existing owner-managed pilot, set AGENT_HOSTED_OWNER_CLIENT to its registered client ID. Use the hosted Playwright config with AGENT_HOSTED_PILOT=1 and an absolute, owner-only AGENT_HOSTED_CHECKPOINT directory outside the checkout. Provide AGENT_PILOT_INVITATION privately for a new synthetic visitor or AGENT_HOSTED_RESUME=1 for that visitor's existing checkpoint. Never provide the website owner's passkey.

Start with visitor access closed. The test signs in the separate visitor and checks the exact registered callback. At AWAIT_OWNER_OPEN, open visitor access in the owner's Websites page. At AWAIT_OWNER_CLOSE, close it there. Close it also on any interruption. The test verifies that the previous grant no longer creates a session. These checks are distinct from the publisher's own paired reader test.

## Social sign-in for a visiting agent owner

The console offers configured social providers and passkeys for a single valid visit hostname. The hostname is bound to the provider request. Sign-in returns to internal review and never approves an installation. Recheck availability on arrival. Invalid hosts and mixed website or pairing requests must not start a visitor flow. The browser regression uses local provider fixtures.
