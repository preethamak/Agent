# Run Continue with Agent on Vercel

Use one Next.js project for the website and a separate Node project for the issuer. The first release can serve the developer guide and interactive playground without a database. Hosted agent login needs a separate Node issuer and a shared PostgreSQL database. Keep the pilot restricted to synthetic data. Check [Hobby plan eligibility](https://vercel.com/legal/terms) before inviting external users. Do not enable paid resources for the rehearsal.

## Publish the developer preview

1. Import the production branch of this monorepo as a standalone **Next.js** project with root directory `apps/web`, Node.js 24.x and access to shared files outside the root. Keep the framework's install and build defaults. The single public mount is `/`. Use the existing project alias.
2. Enable [Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables). The production build uses `VERCEL_PROJECT_PRODUCTION_URL` to link to the approved Markdown guide. Arbitrary request headers and query strings cannot choose the guide. Keep `NEXT_PUBLIC_AGENT_ORIGIN`, `AGENT_VERCEL_CONSOLE` and all database settings unset for this stage.
3. Verify the homepage, button studio, docs, playground and setup guide. The console explains that account creation and passkeys are unavailable. The registry returns HTTP 503 while disabled. This response confirms the preview boundary and gives no evidence of real agent sign-in.
4. From a trusted checkout with the [local prerequisites](run.md), run the following separately. The first command builds a local production-mode preview, which replaces the current Next.js build. The second verifies the deployed project alias using a clean Chromium context. Replace the alias with your own. Neither command creates operator accounts. Run `npm run build` again before starting the regular local server.

```sh
npm run check:vercel
npm run check:vercel -- https://agent-wine-ten-57.vercel.app
```

The browser check confirms the simulated cancel, save and return flows, reads the copied prompts, compares the hosted Markdown with this checkout, and checks the console at 320 and 1280 pixels. The site stays noindex. Only the guide has an explicit crawler allowance. An unpublished sitemap returns 404.

## Keep services separate

| Component                             | Deployment                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web`                            | Public Next.js pages, server actions and the registry API on one origin                                                        |
| `apps/issuer`                         | Separate Node 24 function on Vercel or an independent server using `npm run issuer:pilot`. Vite targets the Cloudflare Worker. |
| `apps/margin`                         | Standalone example relying site for local acceptance tests                                                                     |
| Python, Java, Node and React packages | SDKs and clients consumed by integrators                                                                                       |

No Vercel Services rewrites or bindings are required. Browsers, website backends and connectors must reach the pinned public issuer directly. The console and issuer share the registry with different database permissions. Keep issuer signing material out of the Next.js project. Keep partner callbacks and application data at the relying site.

## Package the issuer on Vercel

Use a separate project rooted at `apps/issuer` with access to the workspace root and Node 24.x. Keep the install command and output directory on their default settings. The checked-in `vercel.json` disables Vite detection and selects `node build-vercel.mjs`. It creates one Node function in Build Output API v3 format. Every issuer path goes to that function with its original query, body and cookies. No static output directory is expected. Keep the Cloudflare build for Worker tests only.

Leave all activation settings unset for a build-only deployment. Requests including `/healthz` and discovery must return 503, with no account, signing or database activity. A Ready deployment verifies packaging only. Avoid pointing the console or a partner at that deployment.

For local verification, start at the monorepo root with Node 24, the locked dependencies and the prerequisites in [Run](run.md). Run browser suites sequentially.

```sh
node --test tests/vercel-issuer.test.mjs tests/vercel.test.mjs
node apps/issuer/build-vercel.mjs
npm run build:pilot
AGENT_TEST_NODE_ISSUER=1 AGENT_TEST_HTTPS=1 AGENT_TEST_VERCEL=1 bash scripts/check-worker.sh tests/partner.spec.mjs
```

The test loads the packaged function, supplies an isolated issuer configuration, and emulates Vercel HTTPS headers over loopback. It exercises real signatures and local PostgreSQL. Verify the actual edge separately.

For an attended pilot choose exactly one issuer deployment. To use this project instead of Render, follow the database and signing instructions below. Use only an eligible personal, non-commercial Hobby project. Set production-only `PGHOST`, `PGPORT` (optional), `PGUSER`, `PGDATABASE` and `PGPASSWORD` for the restricted issuer role, plus `AGENT_PILOT_ORIGIN` and `AGENT_PILOT_ISSUER` for the permanent HTTPS hosts. Set `AGENT_ISSUER_JSON` to the private key schedule and storage configuration in the project's secret settings. Never supply these secrets to the web project, preview environments or source control. Leave listener, file and Render settings unset. Activate `AGENT_VERCEL_ISSUER=1` last and redeploy. Each warm instance can open two database connections. Check total connection capacity before use.

Test discovery, signing keys, origin checks, fresh-browser return, and disabled registrations on a separate staging registration before production. Check that aliases cannot sign in. If verification fails, remove the activation variable and redeploy. Keep the identity keys and database intact.

## Prepare a restricted pilot on permanent hosts

1. Verify DNS and HTTPS for both names. Gate access to the console before enabling it. During the pilot make sure intended operators and connectors can reach the necessary routes and other users cannot register. The console flag alone does not enforce an invitation list. Passkeys depend on the final operator hostname. Website accounts depend on the exact issuer and subject.
2. Follow the [database preparation](cloudflare.md#prepare-the-environment) through the migrations and role grants. Skip Hyperdrive for Vercel. Use a dedicated console login and direct TLS endpoint or a provider-managed PostgreSQL pool that supports transactions. The Next.js process keeps up to two connections per warm pool. Check aggregate database limits before scaling. Apply the [separate issuer grants](free-pilot.md#connect-postgresql) and follow the issuer instructions above or the [Render setup](free-pilot.md#connect-the-issuer). Keep all signing keys and backups private.
3. Add these **Production-only** variables to the web project. Use the platform's secret settings for credentials. Keep them out of Preview, Development and client variables.

| Variable                                       | Meaning                                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------- |
| `OPERATOR_ORIGIN`                              | Exact web origin, for example `https://app.example.org`                         |
| `PILOT_ISSUER`                                 | Different issuer origin, for example `https://id.example.org`                   |
| `PGHOST`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Console PostgreSQL settings, with a bare server hostname and a restricted login |
| `PGPORT`                                       | Optional PostgreSQL port, default 5432                                          |
| `AGENT_VERCEL_CONSOLE`                         | Set to `1` last, once the access restriction, issuer and database are ready     |

4. Redeploy and verify both the permanent host and the temporary alias. The latter must still show the disabled console. A matching origin is required for browser actions. Database connections use certificate checks. Set `AGENT_PILOT_ORIGIN` and `AGENT_PILOT_ISSUER` in the issuer and trusted connector environments to match the respective web settings. Run `npm run pilot:ready` before a live rehearsal.
5. Rehearse backup passkey sign-in and lost-device removal, owner approval, a website task, a fresh-browser return and revocation with synthetic data. Verify recovery against a restored database before admitting an external tester. If anything fails, remove `AGENT_VERCEL_CONSOLE`, redeploy, restrict the issuer and verify that registration is closed. Retain identity keys and the database.
6. Keep `NEXT_PUBLIC_AGENT_ORIGIN` unset until the public site is approved for search. At release, configure the final verified HTTPS origin at build time and redirect the temporary alias to it. Check the canonical URLs, robots policy and sitemap. Console pages must remain noindex.

See the [launch review](production-readiness.md) for outstanding operational checks. Local tests and a successful website deploy cannot certify the hosted issuer, a physical passkey, or a partner integration.

## Disposable project-domain beta (internal only)

For the existing Agent projects, an explicitly opted-in rehearsal may use
`https://agent-wine-ten-57.vercel.app` and `https://agent-issuer.vercel.app` while waiting for an owned domain.
Do not enable real customer accounts, commercial use, or public registration.
These project aliases must never become the permanent issuer or passkey origin.
All beta identities and website accounts must be reset when switching domains.

Set `AGENT_DISPOSABLE_PILOT=1` on both Production projects only, with system
variables enabled and the exact respective origins above. The project production
URL must match. Keep all activation switches off until the database logins,
keys and access restrictions are configured. Generate an independent random
32-byte hex invitation in operator-controlled storage. Set only its SHA-256
hex digest as `AGENT_PILOT_INVITE_HASH` on the console. Invitations must be
shared privately, never committed or sent in URLs. Reset the invitation
digest after enrollment. Do not set the SEO origin to these aliases.

Use a fresh DNS-verified relying-site registration and isolated synthetic
data for hosted testing. Preserve existing human authentication and private
staging. Confirm clean-browser authentication, return, denial and revocation
before proceeding. A permanent independently owned domain remains required
for lasting identities.

### Disposable hosted rehearsal (18 December 2026)

The Agent ID console and issuer were deployed separately on Vercel aliases using
restricted PostgreSQL roles. Abscissa's isolated `agent-pilot.abscissa.dev`
Worker uses its own D1 database and website proof key. This does not authorize
real customer identities, production Abscissa, or changes to private staging.

The attended synthetic test is opt-in (`AGENT_HOSTED_PILOT=1` with
`playwright.hosted.config.mjs`). Keep the invitation and checkpoint outside
the repository, in a private directory; the checkpoint contains synthetic
virtual passkeys. On interruption, resume with `AGENT_HOSTED_RESUME=1` and the
same checkpoint. Do not use real credentials. Run against the designated
disposable origins only. For the initial registration, the test pauses for DNS
verification and Worker configuration.

Verified hosted result: 1 passed (28.1s). Separate synthetic publisher and
visitor operators authenticated; website DNS and key possession were verified;
visitor discovery, runtime pairing, owner approval, and OIDC login succeeded.
A fresh browser returned to the same account with its saved item. The test
removed that item, signed out, closed visitor access, confirmed discovery
returned 404, and confirmed a fresh login was denied. The synthetic site remains
registered. That rehearsal used closed visitor access. Permanent customer identities are not
supported on disposable Vercel aliases.

The console's row lock uses the underlying website table with the same HTTPS,
verification, key, enabled and visitor-version checks as the registry view.
No additional UPDATE privilege on the read-only view is required.

## Optional operator sign-in with Google or GitHub

Keep passkeys available. A provider authenticates a human operator only. The agent receives no Google or GitHub access. Existing passkey accounts cannot be joined by email or display name.

1. Apply `packages/registry/migrations/011_social.sql` with the database migration role. Give only the console role SELECT and INSERT on operator_identities and SELECT, INSERT and DELETE on operator_signup. The issuer needs neither table.
2. Register a web client for each enabled provider. Use the exact console origin followed by `/console/auth/google/callback` or `/console/auth/github/callback`. Use separate clients for the disposable beta and permanent deployment.
3. In the console project only, set the server-side variables `AGENT_GOOGLE_CLIENT_ID` and `AGENT_GOOGLE_CLIENT_SECRET`, or the corresponding `AGENT_GITHUB_CLIENT_ID` and `AGENT_GITHUB_CLIENT_SECRET`. Set `AGENT_SOCIAL_LOGIN=1` and redeploy. Never put these values in public variables, installation prompts or the issuer.
4. Use an invited test identity. Cancel once, then approve, complete passkey enrollment within five minutes, sign out, and check both methods return to the same workspace. Repeat via the website owner link. Recheck the passkey path with the flag off. A provider session alone cannot enroll a new beta account.

To disable provider login, remove the flag and redeploy. Existing console sessions do not end automatically. Use personal session management to sign out other browsers.

## Per-site runtime removal

Apply packages/registry/migrations/012_site_removal.sql as the migration role before rollout. The console role needs UPDATE on installations.sites and INSERT on installation_events including removed_site. No new issuer permissions are required. The owner control is hidden before migration. For a rollback, revert the application first and retain the audit column and constraint so recorded removals remain readable.

## One-time Google operator invitation

Apply packages/registry/migrations/013_google_invitations.sql before rolling out the console. Grant SELECT and DELETE on operator_google_invitations to the console role only. Keep INSERT with the administrator. Never grant issuer access.

Only in invite mode, have the tester sign in with Google and provide the reference shown on their enrollment page privately. Verify the tester through an independent trusted channel. The reference is a pseudonymous identifier, never proof of identity. With the administrator role, insert the approved reference as a bound parameter.

```sql
INSERT INTO operator_google_invitations(reference, expires_at)
VALUES ($1, clock_timestamp() + interval '24 hours')
ON CONFLICT DO NOTHING RETURNING expires_at;
```

The tester refreshes within five minutes or signs in again with the same Google account. Creating a passkey consumes the invitation in the same transaction as account creation. Registration failure rolls back redemption. The original operator invitation remains valid. Delete a pending row to withdraw approval. Expired rows confer no access and can be removed by the administrator.

## Self-service operator enrollment

The pinned temporary console accepts new accounts with a user-verified passkey.
A social provider is optional. New users can start at /console?visit=abscissa.dev.
Signup creates a separate workspace. It does not pair a runtime, import a legacy
workspace, or grant membership on the requested website. An owner still reviews
the exact hostname and approves the installation fingerprint. A person arriving
at the confirmation screen can start setup without forwarding the OIDC request.

For a restricted enrollment window set AGENT_BETA_SIGNUP=invite with a valid
AGENT_PILOT_INVITE_HASH and redeploy. The default is open. Unknown modes disable
the disposable console. The signup burst limit is per instance, not a global quota.

To rehearse live signup, run tests/abscissa-signup.spec.mjs using the hosted
Playwright configuration with AGENT_ABSCISSA_SIGNUP_TEST=1. Set AGENT_PILOT_ORIGIN
and AGENT_PILOT_ISSUER to the pinned beta origins. This creates a synthetic
operator and agent. It removes the test bookmark, signs out and revokes
the installation. The synthetic owner and agent records remain.

## Verify the hosted beta downloads

Run `npm run build` at the revision intended for production, then `node scripts/verify-beta.mjs` from the repository root with Node 24. The checker uses the fixed beta aliases, public issuer metadata, the console, the Markdown guide and Abscissa's agent status endpoint. It compares the remote checksum manifest with the release built on this machine and verifies all four archives before reporting ready.

A missing or mismatched manifest skips archive requests. A failed check exits with code 1. If the provider rate limits a deployment, leave existing registrations, database bindings and domains unchanged. Retry after the provider's stated reset. A passing check confirms public routes and artifacts only. It does not exercise login or prove that the issuer is running a specific commit. Verify the deployment revision separately and run the attended sign-in and returning-account tests.

For a release decision, use `node scripts/verify-deployment.mjs FULL_MAIN_SHA` with the GitHub CLI signed in. Build the downloads from that revision first. The command checks both Vercel project statuses on the requested main commit and runs the public checks above. A missing, pending or failed deployment keeps the result false. A different main revision stops the check. Confirm the production aliases in Vercel before opening access.

After upgrading Abscissa, run `AGENT_BROWSER_LIVE=1 AGENT_EXPECT_SESSION_CONTROLS=1 npx playwright test -c playwright.hosted.config.mjs tests/abscissa-signup.spec.mjs -g Browser-only` with approval to create a synthetic owner and agent. This checks a future expiry on both visits, restores the saved investigation, removes it, checks HTTP 401 after each sign-out and revokes the browser installation. The synthetic account records remain.
