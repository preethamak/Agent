# Run Margin and Fieldnotes together

Use one private Codespace with synthetic accounts. The issuer and both applications run as three independent processes on loopback. Each website owns its own accounts, permissions and SQLite database. All processes still share one operating system user. Keep every port private.

## Connect each website once

1. Finish [local setup](run.md), open `/console` and sign in as a workspace owner. Stop any running single-site demo.
2. In **Manage websites**, register **Margin** using **Use Margin example**. Register **Fieldnotes** with its suggested loopback callback. Use different hosts. Existing registrations can be reused.
3. Open each website and expand **Use a shared provider**. Run its exact setup command in the repository root. Substitute the values shown in the console for the placeholders below.
4. Copy only the public line beginning with `site-v1.` from your own terminal. Paste it into **Public setup code** for that same website. Select **Connect website**. Repeat for the other website.

```sh
npm run client:setup -- <client-id> <exact-callback>
```

This permanently switches that registration to signed client authentication. The command creates a local P-256 key and signs the client ID, callback and public key. Running the command again with the same values uses the existing key. Never paste a key file into the console. There is no key replacement or recovery flow yet. Losing a website key prevents future sign-in using that registration.

## Start three processes

From the project root, run each command in a separate terminal. Wait for the issuer to start before launching either website. Leave all three running.

```sh
npm run issuer:dev
npm run site:serve -- <margin-client-id>
npm run site:serve -- <fieldnotes-client-id>
```

The local issuer loads connected websites on startup. Restart it after adding a website. Disabling one immediately blocks new agent sign-ins, even if the issuer is already running. Website sessions expire according to each site's policy. The shared issuer persists pending approvals, browser interactions and grants in PostgreSQL. A restart does not extend their lifetimes. The browser and website must remain open, and both the development signing key and the separate storage key must stay available. If a network request fails while the provider is down, start a fresh sign-in.

## Signing key rotation

These timings describe the default `issuer:dev` mode. The optional [AWS KMS launcher](managed-signing.md) uses explicit UTC activation times and has its own offline rehearsal.

The shared issuer publishes two public RSA keys at the JWKS URL in its discovery document. One signs ID tokens. The other is ready for the next rotation. Match the token's `kid` with the corresponding key through your OIDC library. Never rely on array position in website code.

| When | What changes |
| --- | --- |
| First startup | The issuer keeps the original development key ID if a legacy key exists. It generates a successor and publishes both public keys. |
| After 30 days | The successor starts signing. The issuer publishes a new successor and retains the previous public key for ten minutes. ID tokens last two minutes. |
| After the overlap | The issuer removes the retiring public key. Website accounts and runtime installations keep their identifiers. |
| After downtime | Startup checks the schedule. An overdue change advances one generation and starts a fresh overlap at activation. |

The issuer checks once per minute. A failed refresh leaves the running handler in place and retries on the next check. Changing issuer signing keys does not rotate a website credential or revoke a runtime. The single-site examples still use ephemeral keys.

### Recovering a development issuer

Keep the entire `.local/issuer` directory private and preserve it together with the matching registry. A legacy `development.pem` stays in place after import. Protect that file too. Never paste or commit the directory contents. Deleting the entire directory can turn a restart into first-time setup.

If the issuer refuses startup, stop it and check ownership and permissions first. Directories require owner-only access and files must be private. For missing or damaged state, restore the complete matching directory from a trusted private backup while the issuer is stopped. Never generate a fresh storage key to repair an existing installation. Restart the issuer and confirm the published key IDs and a returning account on both sites. If no backup exists, treat the old identity material as lost.

Run `node --test tests/issuer-keys.test.mjs` for the isolated signing and restore tests. See [database recovery checks](run.md#recovery-checks) for the separate PostgreSQL drill. These checks use synthetic data. They do not prove recovery of a deployed system.

## Verify an account on both sites

In **Agents**, create an agent and [pair a runtime](runtime.md). Select both websites. Use the returned installation ID in a fourth terminal.

```sh
npm run margin:visit -- <margin-client-id> <installation-id>
npm run site:visit -- <fieldnotes-client-id> <installation-id>
```

Each visit opens a clean browser. The first pair of visits adds a book and saves a journal revision. Restart just the issuer and repeat. Both counts should advance from one to two. Pair another installation to that same agent and repeat twice more. The websites should each have four records or revisions. Personal accounts in [Margin](margin.md) stay separate.

For an automated run, stop the three processes and run `npm test -- tests/provider.spec.mjs` after building. The test uses the test registry and temporary key directories. It rotates keys between approval and code exchange, compares the two site subjects, checks returning local account IDs and exercises a personal passkey while the issuer is down. Only the signing schedule clock advances. Browser sessions and OIDC expiry checks use real time.

## Troubleshooting

- **Website unavailable**. Check the exact callback in the console and confirm the website is active. A connected website requires `site:serve`. Unconnected examples use [the single-site commands](websites.md).
- **Port in use**. Stop the old demo or issuer before starting another issuer on 4310. Keep these servers stopped during the full test suite.
- **Setup command fails**. Check that the client ID and callback match the original setup. The website directory under `.local/websites` and key file must be private to their owner. Preserve existing files.
- **Changed Codespace**. This setup depends on local files, the PostgreSQL cluster and the passkey origin. Plan for data loss if the Codespace is deleted.

This exercise demonstrates a local integration. It does not prove control of an external domain, independent partner adoption or compatibility with a different runtime implementation.
