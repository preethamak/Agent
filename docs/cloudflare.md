# Run a private Cloudflare pilot

The console runs on a Cloudflare Worker with Hyperdrive. The OIDC issuer runs on Node.js 24 LTS with a direct TLS connection to the same PostgreSQL database. Keep the console and issuer on distinct HTTPS hostnames. The operator signs in with a passkey and the agent signs in with its own approved installation.

**Search visibility.** Leave `NEXT_PUBLIC_AGENT_ORIGIN` unset for a private pilot. Public pages default to noindex, robots.txt disallows crawling and sitemap.xml returns 404. These signals do not control access. Keep the preview private and require operator authentication for workspace data.

For a future public release, supply the final verified HTTPS website origin at build time. Use a bare origin without credentials, port, query or path. Only the home page, docs, integration studio and playground opt in. Rebuild after changing this value. Check the deployed robots.txt, sitemap, canonical and social URLs and confirm that the console stays noindex before requesting indexing. To rehearse without publishing, run `NEXT_PUBLIC_AGENT_ORIGIN=https://agent.example.org npm run build` and `NEXT_PUBLIC_AGENT_ORIGIN=https://agent.example.org npm test -- tests/discovery.spec.ts`. Rebuild without the variable before starting a private preview.

**Cost boundary.** Rehearsals only use the development environment. The hosted path needs a domain, a PostgreSQL host and an available Node machine with HTTPS ingress. An existing host can serve an attended pilot while it is online. Its downtime interrupts new agent sign-ins. Confirm free quotas for each service and disable paid fallback. Do not expose a Codespace port to run this service.

**Scope.** Node and Python MCP installations can sign in to registered loopback apps and verified HTTPS websites using the Node, Python or Java website SDK. Keep loopback apps on the browser's computer. A partner server keeps its own private key, accounts and application data. See [website setup](website-packages.md#connect-to-the-hosted-pilot) for the TXT record and callback requirements. Use synthetic data in the private pilot. After a verified site opts in to [visiting agents](visitors.md), a different workspace can pair an installation specifically for that site. Existing installations cannot expand their signed allowlist. Apply migration 010 and refresh the issuer role grants before releasing either service.

For an attended pilot without an existing Node host, see the [Render and Neon setup](free-pilot.md). The private TLS listener below remains the default.

## Rehearse without an account

Use Node 24, npm, PostgreSQL 16 client and server tools, Chromium for Playwright, Bash and OpenSSL. Follow the [local setup](run.md) for the checkout. Run these commands from the repository root, one at a time. They share test ports.

```sh
npm ci
npm run check:sdks
npm run test:workers
npm run test:pilot
npm run check:pilot
```

- `test:workers` is a separate regression suite for the older two-Worker experiment. The installed OIDC library explicitly excludes workerd. Keep its warning visible. The Worker issuer is outside the pilot release path.
- `test:pilot` builds the console, checks the Node launch command against a disposable TLS PostgreSQL cluster, and exercises HTTPS website sign-in. It uses the Node, Python and Java SDKs and a Codex app-server host with Python MCP. Only the temporary test processes trust the disposable certificate. See [website prerequisites](website-packages.md) and [Python setup](python-runtime.md).
- `check:pilot` tests the Node configuration and bootstrap, builds only the console Worker and runs a prebuilt Cloudflare dry run. With no pilot variables set, it uses reserved example origins and a dummy Hyperdrive ID. Inspect the console upload size. A local build cannot establish live CPU or query use.

## Prepare the environment

1. Pick permanent, distinct HTTPS origins for the web app and issuer in a Cloudflare zone you control. Passkeys use the operator hostname. Website accounts use the exact issuer and subject. Moving either host later can interrupt access. Check for existing DNS records and routes before claiming the names.
2. Use a dedicated empty PostgreSQL database with TLS, a migration owner and a separate application role. Use the provider's secure connection settings. From an authenticated migration shell on this database, run all migrations in order, including 008 for partner websites and 009 for operator passkey changes. Each file owns its transaction. Stop on the first error.

```sh
for migration in packages/registry/migrations/*.sql; do
  psql -X -v ON_ERROR_STOP=1 -f "$migration" || exit 1
done
```

3. Allow the runtime role to connect, use the schema, read and change application records, and use the required sequences. Include SELECT on the `active_agent_sites` view. The console needs access to `operator_passkeys`, `operator_key_changes` and `operator_sessions`. Keep those tables inaccessible to the issuer login. Keep schema ownership with the migration role. Connect Hyperdrive to the database using the runtime role and its direct database endpoint. **Disable [query caching](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/)** for this binding. Session status and revocations must be fresh. Hyperdrive provides pooling and requires a separate database.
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

The file contains two issuer-only values, `STORAGE_KEY` and `SIGNING_SCHEDULE`. Only the issuer receives them. The first is a 32-byte base64url key used to derive independent protocol protections. The second is a JSON string with three RSA-3072 private keys and activation times in Unix milliseconds. The first is active immediately. The others activate at 30 and 60 days. The issuer publishes the next public key early and retains the previous public key for ten minutes after activation. Before the last activation, stage a new successor by extending the same plan. Keep at most six entries and preserve the current and overlapping versions. The last key otherwise keeps signing. Keep an encrypted backup paired with the matching database. Reinitializing the file loses access to existing encrypted state.

## Run the issuer on Node

Use a dedicated Linux account on the Node host. Install the pinned workspace dependencies. Keep the browser, website and console environments separate from the following service settings.

| Setting | Source |
| --- | --- |
| `AGENT_PILOT_ORIGIN`, `AGENT_PILOT_ISSUER` | The two HTTPS origins used for the console build |
| `AGENT_ISSUER_FILE` | Absolute path to the existing issuer JSON file from step 5 |
| `AGENT_TLS_CERT` | Absolute path to the certificate chain in PEM format. The leaf must cover the public issuer hostname. |
| `AGENT_TLS_KEY` | Absolute path to the matching private TLS key |
| `PGHOST`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Service environment from the PostgreSQL host, using the runtime role and verified TLS |
| `PGPORT` | Optional database port, default 5432 |

Use a service secret store for the password. The issuer JSON and TLS private key must be regular files owned solely by the service account with no group or other access. Use separate signing and TLS keys. Keep both outside the checkout. If PostgreSQL needs a private root, supply the trusted CA through `NODE_EXTRA_CA_CERTS` when starting Node.

Run `npm run issuer:pilot` from the checkout. For a supervisor use `node apps/issuer/node-pilot.mjs` directly. The service verifies its configuration, loads the current key schedule and checks the database before listening on `https://127.0.0.1:4310`. It prunes expired state at startup and on the first request after five minutes of activity or idleness. Idle time alone does not trigger a database query. Allow at least 15 seconds for SIGTERM. Restart after updating the key plan or renewing the TLS certificate. Retain the original storage key.

Use a private HTTPS ingress on the same host. For [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/), route only the issuer hostname to the loopback HTTPS service. Set `originServerName` and the forwarded Host to the issuer hostname without a scheme or port. Set `caPool` for a private origin CA. Keep certificate verification enabled. Do not cache issuer responses or log request bodies, full URLs or authorization headers.

## Release checks

- Restrict the pilot to approved participants. Check the console domain and registry binding with the real deployment settings via `npm run check:pilot`. Deploy only the console from `apps/web` using `../../node_modules/.bin/cf deploy --prebuilt`. Keep the previous console build, Node revision and matching issuer state for rollback. Never deploy the example build or the experimental Worker issuer.
- Confirm the ingress policy allows the intended machine clients to use discovery, enrollment and token exchange. A browser-only access gate can interrupt those calls.

- Check discovery at `$AGENT_PILOT_ISSUER/.well-known/openid-configuration`. Confirm the issuer and JWKS host, HTTPS redirects and scheduled cleanup. Create and return to a passkey account on the console. Register Margin and Fieldnotes, bind the public setup codes and run each site's displayed commands locally. In each terminal, apply the public origin command first. No database settings or issuer secrets go to a website or agent.
- Pair two installations and verify eight saved visits across two websites from clean browsers. Check separate human and agent accounts, stable site subjects, denied access on revocation, and personal login during issuer downtime. Restore a backup to an isolated database and repeat a return visit. The [pilot goal](goal.md) also requires evidence from independent teams.
- Keep the [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) and [Hyperdrive Free](https://developers.cloudflare.com/hyperdrive/platform/pricing/) quotas in view. Current ceilings are 100,000 dynamic requests and 100,000 database queries per day, with 10 ms CPU per Worker invocation. One sign-in can require multiple requests and queries. A PostgreSQL host has separate quotas. Check both warm and cold passkey, enrollment, token, SSR and cleanup paths in live metrics. Stop the pilot on CPU limit errors, stale reads or failed revocation. Do not enable paid fallback automatically.
