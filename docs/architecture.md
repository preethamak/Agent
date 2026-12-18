# Continue with Agent · implementation decisions

## Product boundary

Any integrated website should accept an enrolled agent through our identity provider. People and teams administer agents, registrations and consents. An agent authenticates as itself. Sites decide membership and actions. An invitation or trial is a site policy.

## Current development slice

| Area | Responsibility | Current limit |
| --- | --- | --- |
| apps/web | Next.js App Router, TypeScript, Tailwind. Manage agent identities at /console and register sites at /websites and configure a button at /integrate. | An operator session and active membership control workspace access. The studio simulates the button. |
| packages/registry | PostgreSQL workspaces, agents, installation public keys, subjects and lifecycle events. | Owners can grant access to Board, Notes and registered development websites. |
| apps/issuer | oidc-provider serves discovery, public keys, interactions, authorization and exchange on a fixed loopback interface. | The shared issuer uses encrypted, expiring PostgreSQL records and local development keys. Single-site demos use temporary keys and memory. |
| packages/runtime | Node connector for CLI pairing and same-tab sign-in to the local issuer. | Local filesystem key storage, fixed issuer, registered callbacks and loopback transport. |
| packages/identity | Website-side server client using openid-client. Start code flow with S256, state and nonce. Validate the response and require the signed agent claim. | A private workspace package. The host must store and consume transactions atomically. |
| tests | Chromium launches the built website and drives two distinct test origins. Check accounts, revisions, installation disablement and a second agent. | The default browser suite covers Node. The portability run pairs Python over stdio MCP separately. External partners remain untested. |

Never enable the fixture for public traffic. Test servers bind to loopback with separate origins and reject unexpected hosts. The HTTP exception is restricted to fixture addresses. Only the separate console handles operator access. Runtime key proof is separate from identity administration. See the [pairing protocol](runtime.md). The original test signs a short-lived interaction using a process-local installation key. The owner enrollment test launches the CLI in a separate process and reopens an installation from its temporary private directory. The model never supplies a signing payload. Keep test signing and redirects out of application logs. The displayed Next.js button is a design preview separate from the executable protocol tests.

### Independent runtime

The [Python runtime](python-runtime.md) pairs through the loopback enrollment API with its own Ed25519 key. The process receives an installation ID at launch. The available identities and sites cannot be changed by a tool call. The connector creates one isolated Chromium context and retains it for an in-process website adapter. The optional reference actions verify saved work in that same tab. Stdio callers do not receive reusable browser state. Each caller needs its own process.

## Local client registration

The [website guide](websites.md) covers the runnable setup. PostgreSQL stores the exact callback, host sector, workspace and the owners responsible for registration and retirement. The development environment is implicit in the development_sites table. A host remains reserved after retirement. Read and mutation requests recheck workspace ownership. A runtime receives a list of allowed client IDs at enrollment. A new client needs a separate explicit grant. The original Board and Notes aliases remain reserved for the test harness.

The single-site launch script resolves an active registration once, constructs the local issuer and starts a separate relying HTTP server with the same temporary client secret. The connector resolves a registered ID at its fixed issuer and checks the browser origin, exact redirect, scope and signed interaction context. The provider checks the site during confirmation and installation lookup, including at code exchange. The identity client verifies the signed ID token. Fieldnotes stores its local accounts and membership decisions in SQLite and rechecks membership on protected requests. A restarted demo can recover a journal using the durable pairwise subject despite process-local issuer state.

In single-site mode, Fieldnotes and the issuer use separate HTTP origins in one local launch process. The example cannot register external domains or serve as proof of a partner deployment. The configuration export includes no secret. External integration needs independent credential provisioning, host verification, HTTPS, durable issuer state and a review of the agent profile.

### Hosted HTTPS callbacks

The hosted pilot adds a separate proof of control over the exact hostname. The website owner publishes a one-time TXT record at `_agent.<hostname>`. The console asks a fixed DNS resolver for that name. It checks workspace ownership again after the lookup and binds the result to the original, unexpired challenge. A pending claim does not reserve the host. A successful claim reserves it across workspaces, including after disablement, to preserve the account boundary.

The `active_agent_sites` view requires current DNS verification and a bound public client key for HTTPS sites. Registration stays with the publisher. Visiting agents require [explicit per-host access](visitors.md). The visitor’s owner approves a single-site installation in a separate workspace. At issuance and exchange the client must still be active and the installation must match the current opening of that site. Closing and reopening invalidates old visitor versions without changing the publisher’s own access. Verification expires after 30 days. A renewal challenge leaves the current verification in effect until its original deadline or successful renewal. The partner manages its own application sessions. See [website setup](website-packages.md#connect-to-the-hosted-pilot).

### Shared development issuer

The [two-site setup](shared-provider.md) separates registration from process startup. A website generates its own P-256 key. It signs a versioned setup message containing the registered client ID, exact callback and public key. The authenticated workspace owner approves this public proof. This proves key possession. The local development issuer serves loopback registrations only.

PostgreSQL binds the public key and records who approved it and when. A registration accepts one key and the key remains reserved after disablement. Website client keys have no reset or replacement flow yet. The legacy demo's temporary secret cannot be used once the website is connected. The issuer loads public client information at boot and rechecks site status and method at lookup, confirmation and code exchange.

Each connected website uses the OpenID client library with `private_key_jwt` and ES256. The shared issuer handles [RSA signing key rotation](shared-provider.md#signing-key-rotation). Both example websites use their usual local account stores. The private files are under `.local` and all processes run as the same OS user. File permissions alone cannot isolate the processes from one another. Deployment requires separate service identities, managed keys, verified domains, HTTPS and durable protocol storage.

The issuer gives the pinned OIDC library a public key and an asynchronous signing operation via its experimental `ExternalSigningKey` interface. Only the active key can sign. The local key schedule stores the active and staged RSA private keys and at most one retiring public key. A distinct HKDF purpose derives the AES-GCM schedule key from the local storage key. The schedule and its wrapping secret live under the same OS account.

A PostgreSQL transaction lock serializes local schedule writes. The issuer saves each complete snapshot by atomic rename, constructs the new provider and swaps the request handler. Existing requests retain their old handler. Both handlers use the same database adapter, cookie keys and pairwise subject mappings. This supports one local issuer process. Multiple replicas will require coordinated publication, activation and retirement.

The optional [AWS KMS launcher](managed-signing.md) pins the region, key ARNs, public key fingerprints and activation times from trusted configuration. It verifies the signature returned for each digest locally. It keeps protocol storage separate from the default local mode. The local issuer origin, registry and websites are unchanged. The AWS transport has been exercised offline. Live key access, rollback and emergency retirement remain staging requirements.

## A site with two sign-in options

[Margin](margin.md) runs as a separate process on the fixed development origin `http://margin.localhost:4321`. In single-site mode the launcher passes only its OIDC client configuration and the path to its own database through local IPC. The registry and the runtime do not participate in personal authentication. The website imports the identity client without loading the registry. The launcher and child still share the same OS user.

Margin looks up a human by a verified discoverable WebAuthn credential, and an agent by the verified OIDC issuer and pairwise subject. SQLite enforces separate account shapes. The website scopes reads and writes to the local account ID and allows one signed-in identity at a time per browser. New sign-ins require an explicit sign-out to change identity. Provider discovery happens only when starting agent sign-in. A provider outage leaves the personal path available.

### Shared issuer persistence

The PostgreSQL adapter in `apps/issuer/protocol-store.mjs` stores encrypted short-lived protocol records. The issuer also saves the pending agent challenge and the installation associated with each grant. The single-site launchers use the in-memory adapter and deliberately lose this state at shutdown.

- The shared provider creates a separate random 32-byte local storage key. HKDF derives separate values for record encryption, lookup digests and cookie signing. AES-256-GCM binds each payload to its keyed identifier. Indexed metadata includes the model, expiry, consumption time and opaque record relationships. This protects payloads in a database-only copy. The same development OS account can access the database and key files.
- PostgreSQL rejects expired reads and consumption immediately. Startup and a periodic task each remove up to 500 expired rows. Shared processes run on one clock with no extra token clock tolerance. Deleting a grant cascades to its installation binding and associated credentials.
- The provider checks for a live, unconsumed row in the same update that consumes a code or challenge. Separate workers cannot both succeed. The installation is checked again at exchange, including after a restart.
- A brief restart can preserve an unexpired browser interaction or code. This does not retry a request interrupted in flight. Keep the website process and browser alive. Their local sessions and transaction state still live in memory.
- Production key custody, rotation, multi-host coordination, retention and recovery drills remain open. No issuer or callback port has been made public.

## Trust and lifecycle

- Give each owner a workspace. Require membership and a scoped role for administrative reads and writes. Store stable agent IDs and one revocable credential record per installation. Associate an agent only after operator-confirmed pairing.
- For production, isolate the issuer from both web and relying-party processes. Use trusted HTTPS endpoints, registered exact redirects and a managed signing service with rotation. Bind proof to the current browser, issuer, client, scope, expiry and intended installation. Independently review the proof design before deployment.
- The shared issuer checks installation status at approval and exchange. Revocation blocks completion even when a previously approved grant survives a restart. Site sessions and stored records remain subject to their separate lifetimes. Require a reviewed consent policy for new clients.
- Persist a unique (agent, sector) subject mapping. A website stores an agent-only unique (issuer, subject) account separately from human logins. No implicit linking by name or email. Use one sector per unrelated site. The fixture uses one client per sector. PostgreSQL assigns a random UUID once per mapping.
- Restrict product access on the site. Recheck ownership and membership on every protected action. Plan secure host-only session cookies and explicit CSRF protection. Define existing-session expiry separately from provider revocation. Add back-channel logout and observable delivery before promising instant termination.
- Log only event type, time, outcome and pseudonymous correlation identifiers. Redact secrets, cookies, tokens, proofs, callback query strings and private user data. Permit bounded retries, enforce quotas and publish retention and recovery policies before onboarding external users.

## Operator ownership

The console at /console uses passkeys for people. The test issuer authenticates agent installations separately. Neither operator sessions nor passkey responses are shared with relying websites. Workspace owner and editor permissions apply only to this console.

### Registration and return

1. The server generates a WebAuthn request for the configured console origin. It stores a three-minute challenge, binding the request to a random HttpOnly browser cookie by its digest. A new operator receives a random ID independent of their display name.
2. A single database deletion consumes the unexpired challenge. SimpleWebAuthn verifies the response against the configured relying party, origin and challenge with user verification required. The console stores the public credential and counter. Registration creates the operator, owned workspace, membership, event and first session in one transaction.
3. Operators who still have their development cookie can elect to transfer that workspace during registration. Transfer locks the original record and clears the old lookup value. A later request cannot repeat the transfer. Without that cookie, the original records stay unclaimed. This migration is limited to synthetic development workspaces.
4. A returning operator selects a discoverable passkey. The server checks the user handle and credential, updates its counter and issues a new session. Only the digest of the 12-hour session cookie is stored. Sign-out deletes the current session. Expired rows are ignored and cleaned up on subsequent challenges.

### Operator passkey changes

A passkey belongs to its operator across workspaces. The settings page displays a separate handle, label and UTC creation date. It never renders credential IDs or key bytes. The browser receives credential descriptors only for the WebAuthn ceremony.

Adding a key requires a fresh assertion from an active key on the current account. After verifying the expected challenge, RP ID, origin, user verification and counter, the server issues a separate registration challenge. The registration uses the existing operator handle and excludes previously saved credentials. Each challenge is bound to the console session and consumed once. Signing out clears pending changes. Registration checks the authorizing key again before storing the new public credential.

Removal requires a fresh proof from a different active key. Changes serialize on the operator row before locking sessions. Removal marks the lost key revoked and ends other console sessions in the same transaction. Checking revocation on both credential lookup and session issuance closes the race with sign-in. The current session remains valid after re-verification. No passkey change transfers ownership or rotates agent keys.

### Team and site access

An owner adds an existing operator by exact ID as an editor. Editors can manage agents. Only the owner can grant or remove workspace membership. Everyone can switch to a workspace where they are a member. Agent writes lock the current membership and session and check the workspace selected when the form opened. Removing a membership invalidates the associated active sessions through the database foreign key. A former member must sign in again to return to their personal workspace. A loaded page can still show its previous contents until the next request.

Operator sign-out and membership changes leave independent website sessions unchanged. New agent sign-ins are subject to the agent and installation status. Operators can [prepare a backup passkey](run.md#add-a-backup-and-rehearse-a-lost-device). Losing all keys still locks the operator out. Keep the console private pending real-device recovery drills, rate limits, an invitation policy review and independent security review.

[WebAuthn](https://www.w3.org/TR/webauthn-3/) · [SimpleWebAuthn](https://simplewebauthn.dev/docs/packages/server) · [Session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)


Follow the [milestone plan](goal.md) for operator ownership, enrollment, client registration and independent verification.

## Checks for every change

Run npm ci, npm run check and npm run format:check. Follow the [runbook](run.md) for restart tests. Review git diff and the file list for credentials, generated artifacts and unrelated changes. Report failed or skipped tests explicitly. Chromium layout checks and automated axe scans supplement manual keyboard and screen reader review. Add Firefox and WebKit before promising cross-browser support.