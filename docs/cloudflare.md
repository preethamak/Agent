# Run a private Cloudflare pilot

The operator console runs on one Worker and the OpenID Connect issuer on a separate Worker. Both use the same PostgreSQL registry over Hyperdrive. The operator signs in with a passkey. A paired agent signs in to a registered sandbox with its own installation key. A site decides whether the resulting agent account may save work. No tunnel or running Codespace is required for the hosted provider.

**Scope.** Node and Python MCP installations can sign in to registered loopback apps and verified HTTPS websites using the Node, Python or Java website SDK. Keep loopback apps on the browser's computer. A partner server keeps its own private key, accounts and application data. See [website setup](website-packages.md#connect-to-the-hosted-pilot) for the TXT record and callback requirements. Keep the pilot restricted to approved agents in the same workspace and synthetic data.

## Rehearse without an account

Use Node 24, npm, PostgreSQL 16 client and server tools, Chromium for Playwright, Bash and OpenSSL. Follow the [local setup](run.md) for the checkout. Run these commands from the repository root, one at a time. They share test ports.

```sh
npm ci
npm run check:sdks
npm run test:workers
npm run test:pilot
npm run check:pilot
```

- `test:workers` builds both bundles, checks their configurations and sizes, and runs the browser suite with a disposable PostgreSQL cluster. The shared provider test runs on both Workers. Single-site fixtures keep their isolated issuers. Another run uses HTTPS, two Worker origins and a fresh database. Only that run trusts its one-day test certificate. No system trust store changes.
- `test:pilot` packages all SDKs and the React button, checks host configuration and skill installation, then runs four independent HTTPS cases. Margin uses Node. Fieldnotes uses the installed Node package, Python wheel and Java JAR in turn, then the installed Node package through Codex with the Python MCP server. The second runtime must return to each saved record. The extra trust roots are private to the tests and deleted on exit. Use the [website package prerequisites](website-packages.md) and [Python setup](python-runtime.md) first.
- `check:pilot` builds with reserved example domains and a dummy Hyperdrive ID when no pilot variables are set. It runs the Cloudflare CLI in prebuilt dry-run mode in each app. No deployment takes place. These outputs are disposable. Rebuild from the intended configuration before any deployment.
- Inspect both CLI upload totals. Cloudflare currently counts [uncompressed Worker code](https://developers.cloudflare.com/workers/platform/limits/#worker-size). The test excludes separate assets and source maps. Local timing does not establish edge CPU consumption.

## Prepare the environment

1. Pick permanent, distinct HTTPS origins for the web app and issuer in a Cloudflare zone you control. Passkeys use the operator hostname. Website accounts use the exact issuer and subject. Moving either host later can interrupt access. Check for existing DNS records and routes before claiming the names.
2. Use a dedicated empty PostgreSQL database with TLS, a migration owner and a separate application role. Use the provider's secure connection settings. From an authenticated migration shell on this database, run all migrations in order, including migration 008 for partner websites. Each file owns its transaction. Stop on the first error.

```sh
for migration in packages/registry/migrations/*.sql; do
  psql -X -v ON_ERROR_STOP=1 -f "$migration" || exit 1
done
```

3. Allow the runtime role to connect, use the schema, read and change application records, and use the required sequences. Include SELECT on the `active_agent_sites` view. Keep schema ownership with the migration role. Connect Hyperdrive to the database using the runtime role and its direct database endpoint. **Disable [query caching](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/)** for this binding. Session status and revocations must be fresh. Hyperdrive provides pooling and requires a separate database.
4. Set the three public deployment parameters together in the build shell. Use the actual origins without paths or trailing slashes. Keep the Hyperdrive ID in the build environment. The website and runtime need only the first two values.

```sh
export AGENT_PILOT_ORIGIN=https://console.pilot.example
export AGENT_PILOT_ISSUER=https://id.pilot.example
export AGENT_PILOT_HYPERDRIVE='<actual 32-character lowercase hex ID>'
npm run check:pilot
```

5. On a trusted operator computer, initialize a new pilot once in a private directory outside the checkout. Keep the resulting file out of logs, chat, source control and build artifacts.

```sh
umask 077
mkdir -m 700 "$HOME/.agent-pilot" || exit 1
node scripts/init-pilot.mjs "$HOME/.agent-pilot/issuer.json"
```

The file contains two Cloudflare secret values, `STORAGE_KEY` and `SIGNING_SCHEDULE`. Only the issuer receives them. The first is a 32-byte base64url key used to derive independent protocol protections. The second is a JSON string with three RSA-3072 private keys and activation times in Unix milliseconds. The first is active immediately. The others activate at 30 and 60 days. The issuer publishes the next public key early and retains the previous public key for ten minutes after activation. Before the last activation, stage a new successor by extending the same plan. Keep at most six entries and preserve the current and overlapping versions. The last key otherwise keeps signing. Keep an encrypted backup paired with the matching database. Reinitializing the file loses access to existing encrypted state.

## Release checks

The following are live changes. Perform them only for the intended account and after reviewing the dry run, database, secret custody and access restrictions. A Workers custom domain is a public route. Keep access restricted to pilot participants until the public enrollment controls and review are complete. Confirm the policy also permits the intended machine clients to use discovery, enrollment and token exchange.

- Build both Workers with the actual environment. Verify the domains, database binding and expected secret names in the dry run. From `apps/issuer`, use `../../node_modules/.bin/cf deploy --prebuilt --secrets-file "$HOME/.agent-pilot/issuer.json"`. From `apps/web`, use `../../node_modules/.bin/cf deploy --prebuilt`. Never deploy the example configuration. Keep the previous versions and matching secrets available for rollback.
- Check discovery at `$AGENT_PILOT_ISSUER/.well-known/openid-configuration`. Confirm the issuer and JWKS host, HTTPS redirects and scheduled cleanup. Create and return to a passkey account on the console. Register Margin and Fieldnotes, bind the public setup codes and run each site's displayed commands locally. In each terminal, apply the public origin command first. No database settings or issuer secrets go to a website or agent.
- Pair two installations and verify eight saved visits across two websites from clean browsers. Check separate human and agent accounts, stable site subjects, denied access on revocation, and personal login during issuer downtime. Restore a backup to an isolated database and repeat a return visit. The [pilot goal](goal.md) also requires evidence from independent teams.
- Keep the [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) and [Hyperdrive Free](https://developers.cloudflare.com/hyperdrive/platform/pricing/) quotas in view. Current ceilings are 100,000 dynamic requests and 100,000 database queries per day, with 10 ms CPU per Worker invocation. One sign-in can require multiple requests and queries. A PostgreSQL host has separate quotas. Check both warm and cold passkey, enrollment, token, SSR and cleanup paths in live metrics. Stop the pilot on CPU limit errors, stale reads or failed revocation. Do not enable paid fallback automatically.

The OIDC library reports an unsupported runtime warning under workerd. Keep the Node release path and repeat the two-Worker tests on upgrades. A successful dry run and local HTTPS test provide no live reliability or capacity guarantee.
