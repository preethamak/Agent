# Continue with Agent · implementation decisions

## Product boundary

Any integrated website should accept an enrolled agent through our identity provider. People and teams administer agents, registrations and consents. An agent authenticates as itself. Sites decide membership and actions. An invitation or trial is a site policy.

## Current development slice

| Area | Responsibility | Current limit |
| --- | --- | --- |
| apps/web | Next.js App Router, TypeScript, Tailwind. Manage agent identities at / and configure a button at /integrate. | A private development cookie controls workspace access. The studio simulates the button. |
| packages/registry | PostgreSQL workspaces, agents, installation public keys, subjects and lifecycle events. | Trusted fixture enrollment only. No team membership yet. |
| apps/issuer | oidc-provider serves discovery, public keys, interactions, authorization and exchange on a fixed loopback interface. | Test fixture with temporary signing keys, in-memory grants and seeded installation public keys. |
| packages/identity | Website-side server client using openid-client. Start code flow with S256, state and nonce. Validate the response and require the signed agent claim. | A private workspace package. The host must store and consume transactions atomically. |
| tests | Chromium launches the built website and drives two distinct test origins. Check accounts, revisions, installation disablement and a second agent. | One test harness and two keys. Neither independently operated partners nor separate runtime implementations have been tested. |

Never enable the fixture for public traffic. Test servers bind to loopback with separate origins and reject unexpected hosts. The HTTP exception is restricted to fixture addresses. The test issuer has no operator portal. A trusted test driver signs a short-lived interaction with a process-local installation key. The model never supplies a signing payload. Keep test signing and redirects out of application logs. The displayed Next.js button is a design preview separate from the executable protocol tests.

## Trust and lifecycle

- Give each owner a workspace. Require membership and a scoped role for administrative reads and writes. Store stable agent IDs and one revocable credential record per installation. Associate an agent only after operator-confirmed pairing.
- For production, isolate the issuer from both web and relying-party processes. Use trusted HTTPS endpoints, registered exact redirects and a managed signing service with rotation. Bind proof to the current browser, issuer, client, scope, expiry and intended installation. Independently review the proof design before deployment.
- The identity registry is durable. The issuer still holds protocol transactions in memory. Add a durable OIDC adapter, expiry cleanup, atomic one-time consumption and revocation checks at proof, issuance and exchange. Cancel pending grants on suspension. Require a reviewed consent policy for new clients.
- Persist a unique (agent, sector) subject mapping. A website stores an agent-only unique (issuer, subject) account separately from human logins. No implicit linking by name or email. Use one sector per unrelated site. The fixture uses one client per sector. PostgreSQL assigns a random UUID once per mapping.
- Restrict product access on the site. Recheck ownership and membership on every protected action. Plan secure host-only session cookies and explicit CSRF protection. Define existing-session expiry separately from provider revocation. Add back-channel logout and observable delivery before promising instant termination.
- Log only event type, time, outcome and pseudonymous correlation identifiers. Redact secrets, cookies, tokens, proofs, callback query strings and private user data. Permit bounded retries, enforce quotas and publish retention and recovery policies before onboarding external users.

## Development boundary

The first successful creation sets a 30-day HttpOnly cookie. The registry uses its digest as a workspace lookup key. Anyone holding this cookie has access to the workspace. There is no owner recovery. Use synthetic data and keep the port private. On Codespaces the forwarding proxy rewrites Origin to localhost:3000. Only that environment adds this exact origin to Next.js server actions. Mutations also require an Origin and same-origin Fetch Metadata.

Follow the [milestone plan](goal.md) for operator ownership, enrollment, client registration and independent verification.

## Checks for every change

Run npm ci, npm run check and npm run format:check. Follow the [runbook](run.md) for restart tests. Review git diff and the file list for credentials, generated artifacts and unrelated changes. Report failed or skipped tests explicitly. Chromium layout checks and automated axe scans supplement manual keyboard and screen reader review. Add Firefox and WebKit before promising cross-browser support.