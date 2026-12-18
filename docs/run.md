# Build and test

Use Linux, Node 24.15 or later in the 24.x series, npm, and PostgreSQL 16 server and client tools. Run from the repository root as the normal Codespace user. On Ubuntu with PostgreSQL 16 packages available, install them with `sudo apt-get install postgresql-16 postgresql-client-16 libpq-dev`. Check that `$(pg_config --bindir)/initdb` exists.

```sh
npm ci
npx playwright install --with-deps chromium
npm run check
npm run format:check
```

The check starts a project-local cluster, applies migrations, runs the database tests, builds the Next.js app, checks types and runs Playwright. Use `npm run db:up` alone to start the database after a Codespace restart. It uses peer authentication on a Unix socket under .local/registry and separate agent_dev and agent_test databases. Keep this directory private. The local OS user controls both databases.

## Private preview

After the build, start the application on loopback.

```sh
npm run start -w @agent/web -- --hostname 127.0.0.1 --port 3000
```

Open private port 3000 in a separate browser tab. For editing use `npm run dev` instead. Stop the preview before rebuilding. Use synthetic data only. Open `/` for the public website. The `/playground` simulation keeps example changes in memory until reset or reload. Visit `/integrate` to customize and export the button or `/docs` for the developer guide.

### Sign in as an operator

- In Codespaces the WebAuthn origin is the HTTPS URL for the private port 3000 derived from the Codespace environment. For local development use http://localhost:3000. A separate HTTPS deployment must set OPERATOR_ORIGIN to its canonical origin. Passkeys are scoped to the host. Replacing a Codespace changes that host.
- Open `/console` or choose **Open console**. Choose **Create operator account**, enter a display name and create a passkey on a device you control. In the original development browser, select the transfer option to retain your existing agents. Do this before clearing its old cookies. Keep the original passkey until you have tested your backup.
- Select **Team** to find your operator ID. The owner can add a second operator as an editor using that exact ID. After joining, refresh and select the shared workspace under **Team**. Removing an editor ends their active sessions for that workspace. Their personal workspace stays intact.
- Sign out and return with the same passkey. Clearing cookies ends access from that browser until the next sign-in. No personal credentials are needed for automated tests.

### Add a backup and rehearse a lost device

1. Open **Passkeys** from the console. Choose **Add passkey** and enter a name you will recognize. Choose **Verify existing passkey**, then **Save backup passkey**. Use a separate device or a hardware security key. Each step expires after three minutes. You can keep up to eight active passkeys.
2. From another browser on the same console hostname, sign in with the backup. Confirm you see the same agent and workspace. A second credential in a single password manager may be lost with the same account.
3. If you lose a device, use a remaining passkey to sign in. Under **Passkeys**, choose **Remove** on the missing entry. Verify with a different key. This ends your other console sessions, including ones in shared workspaces. The current session stays open.
4. Review the agents and their runtimes. Removing an operator passkey leaves agent credentials and existing website sessions alone. Revoke any lost runtime separately. Enroll another backup while you still have a working key.

The console refuses to remove the final passkey. There is no email reset, team override or recovery after all passkeys are lost. Replacing the hostname also changes the scope of these credentials. Use synthetic accounts in a Codespace.

## Runtime enrollment

Follow the [pairing guide](runtime.md) with the development console and a second Codespace terminal. Use synthetic agents only. Register a local website under **Manage websites**. Follow the [Fieldnotes walkthrough](websites.md) to run a real sign-in and save a revision. The studio button remains a simulation.

## Website SDK and project skills

Start with the [website package guide](website-packages.md). Run `node /workspaces/Agent/scripts/setup-website.mjs` from a website checkout for read-only suggestions. Add `--install-skill integrate-agent-login` to install project-local guidance without adding a dependency to the app. Adjust the checkout path outside Codespaces.

For the Node.js example, run `npm run sdk:pack` in the Agent checkout. In a separate website on the same machine, install the archive.

```sh
npm install --ignore-scripts /workspaces/Agent/.local/sdk/agent-identity-0.1.0.tgz
./node_modules/.bin/agent-skills integrate-agent-login
```

Follow the [website SDK guide](../packages/identity/README.md) for client registration, callbacks and the two other project skills. The [local issuer](shared-provider.md) and a paired runtime are required for a real sign-in. Skill installation grants no access.

To exercise an external planner on randomized tasks, follow the [two-site planner trial](agent-trial.md). It needs a second terminal or an agent that can read the jobs and write plans. It is separate from the automated release suite.

After the Python and Codex setup below, stop the preview and run `npm run check:release` from the Agent checkout. This runs the base and Python suites, installs the skills into a clean project, checks Codex discovery and exercises the installed website SDK through the Codex host. For focused reruns with the database and build ready, use `npm run test:sdk` for direct Python or `npm run test:skills` for discovery.

### Verify all website packages

Run `npm run check:sdks` to include the Python and Java website clients and the React component. This extends `check:release` with the [build prerequisites](website-packages.md#build) for Maven and Python. Use `npm run test:servers` for a focused rerun when the app and registry are ready. This installs a development JAR and POM in the local Maven repository and the wheel in a project-local virtual environment. The Python website package is separate from the Python runtime used to visit a site.

## Independent Python client

For a second implementation, follow the [Python connector guide](python-runtime.md). On the tested CPython 3.14 Linux x86_64 environment, run `npm run python:setup` once and `npm run check:all` for the base and direct Python suites. The standard `npm run check` only exercises the Node paths. For the optional [Codex host check](python-runtime.md#reproduce-the-host-check), run `npm run host:setup` once and `npm run test:host` after `npm run check:all`. Keep the same database and build available.

## Shared provider

Use the [two-site guide](shared-provider.md) to connect both websites, run one issuer and verify returning accounts. Stop all example processes before running Playwright. The shared test uses the local issuer, Margin on 4321 and Fieldnotes on 4397.

## Verification

Playwright starts a separate production build server on port 3210. Chromium uses localhost for passkeys with a virtual authenticator. Run `npm test -- operator` for the account and team flows. The protocol fixtures use 127.0.0.1:4310, 127.0.0.2:4311 and 127.0.0.3:4312. Keep those ports free and private. No real account credentials are needed. The issuer warning about in-memory grants is expected. The test driver enrolls synthetic keys, and the test websites store their own temporary accounts.

Run `npm run test:db` or select `npm test -- registry`, `npm test -- web` or `npm test -- identity` after a successful build.

## Managed signing

Run `npm run test:kms` after the build and Python setup. The release suite includes this separate two-site run with the AWS SDK and an offline signing simulator. It tests denial during a signing outage, a returning human account, rotation and the same saved work after recovery. See [managed signing](managed-signing.md) for the offline deployment plan check and the separate live rehearsal.

## Recovery checks

After the browser tests finish, run `npm run test:restore` with the test registry idle. The combined `npm run check:sdks` command includes this step. It streams a logical backup of `agent_test` into a disposable PostgreSQL cluster with a private Unix socket and TCP disabled. It compares every public table and sequence position and removes the temporary cluster on exit. The test requires at least one subject mapping. It leaves `agent_dev` alone.

Run `node --test tests/issuer-keys.test.mjs` to check the issuer files separately. The test restores a temporary copy during key overlap, verifies a signature and checks retirement. These two drills do not coordinate a point-in-time service backup or restore website-owned data.

For a persistence check after the full suite, run `bash scripts/check-restart.sh` while other local jobs are idle. It briefly stops the project database, restarts it and compares development agent IDs and test subject mappings. Reload the preview to verify the same agent is still present.

## Test both sign-in options

The [Margin walkthrough](margin.md) covers a personal passkey, a separate agent visit and a repeatable Chromium test inside the Codespace.
