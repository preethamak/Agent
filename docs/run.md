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

Open private port 3000 in a browser tab. For editing use `npm run dev` instead. Stop the preview before rebuilding. Use synthetic data only. Create an agent at / and reload. A browser cookie grants access for 30 days. Clearing it removes access to that workspace. The integration studio at /integrate simulates a button and stores no live site credentials.

## Verification

Playwright starts a separate production build server on port 3210. The protocol fixtures use 127.0.0.1:4310, 127.0.0.2:4311 and 127.0.0.3:4312. Keep those ports free and private. No real account credentials are needed. The issuer warning about in-memory grants is expected. The test driver enrolls synthetic keys, and the test websites store their own temporary accounts.

Run `npm run test:db` or select `npm test -- registry`, `npm test -- web` or `npm test -- identity` after a successful build. For a persistence check after the full suite, run `bash scripts/check-restart.sh` while other local jobs are idle. It briefly stops the project database, restarts it and compares development agent IDs and test subject mappings. Reload the preview to verify the same agent is still present.
