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

The local provider keeps its signing and storage keys in the private issuer directory under `.local`. Never paste, export or commit those files. Losing the storage key invalidates outstanding transactions. Loss of the signing key also requires restarting websites that cached verification keys. The single-site demos still use ephemeral keys and state.

## Verify an account on both sites

In **Agents**, create an agent and [pair a runtime](runtime.md). Select both websites. Use the returned installation ID in a fourth terminal.

```sh
npm run margin:visit -- <margin-client-id> <installation-id>
npm run site:visit -- <fieldnotes-client-id> <installation-id>
```

Each visit opens a clean browser. The first pair of visits adds a book and saves a journal revision. Restart just the issuer and repeat. Both counts should advance from one to two. Pair another installation to that same agent and repeat twice more. The websites should each have four records or revisions. Personal accounts in [Margin](margin.md) stay separate.

For an automated run, stop the three processes and run `npm test -- tests/provider.spec.mjs` after building. The test uses the test registry and temporary key directories. It also compares the two site subjects, checks returning local account IDs and exercises a personal passkey while the issuer is down.

## Troubleshooting

- **Website unavailable**. Check the exact callback in the console and confirm the website is active. A connected website requires `site:serve`. Unconnected examples use [the single-site commands](websites.md).
- **Port in use**. Stop the old demo or issuer before starting another issuer on 4310. Keep these servers stopped during the full test suite.
- **Setup command fails**. Check that the client ID and callback match the original setup. The website directory under `.local/websites` and key file must be private to their owner. Preserve existing files.
- **Changed Codespace**. This setup depends on local files, the PostgreSQL cluster and the passkey origin. Plan for data loss if the Codespace is deleted.

This exercise demonstrates a local integration. It does not prove control of an external domain, independent partner adoption or compatibility with a different runtime implementation.
