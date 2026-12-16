# Register and exercise a development website

For an HTTPS site on your own domain, follow [partner website setup](website-packages.md#connect-to-the-hosted-pilot).

This walkthrough uses an isolated example called Fieldnotes. Use synthetic accounts in a private Linux Codespace. The owner console runs on private port 3000. The issuer and journal listen only on loopback inside the Codespace. Keep these ports private. The browser that visits the journal runs there too.

To keep two sites online together, use the [shared provider guide](shared-provider.md). The single-site launcher below is for registrations without a connected key.

## Set up a site

1. Start PostgreSQL and the owner console using the [run guide](run.md). Sign in as the workspace owner. In **Agents**, choose **Manage websites**.
2. Enter a name, for example Fieldnotes, and the exact callback. The first suggested address is `http://127.0.0.4:4313/callback`. Choose **Register application**. A different site needs a different host, even when it uses a different port.
3. Select **Open integration studio**. The preview is a simulation. **Settings** shows the registered client ID, issuer, callback, and scope. **HTML** links to the server route at `/auth/agent/start`. The example implements both that route and the registered callback.
4. Return to **Manage websites**. Under **Runtime access**, choose **Pair a runtime**. Create or select an agent, check the Fieldnotes hostname and [approve the installation](runtime.md). Keep the installation ID printed during pairing for the next step. Existing installations keep their original access.

## Exercise a real sign-in

Use two terminals at the repository root. Replace the angle-bracket placeholders, including the brackets. The website page also gives you the complete first command.

```sh
npm run site:demo -- <client-id>
```

When the local journal is listening, run the following command twice in the other terminal.

```sh
npm run site:visit -- <client-id> <installation-id>
```

Each run opens a fresh Chromium browser, follows **Continue with Agent**, proves the approved installation to the local issuer, saves one revision in the same tab, reloads the journal and signs out. For a new account the first visit reports 0 → 1 and the second reports 1 → 2. Stop the demo with Ctrl+C. The issuer port is shared with the automated tests. Stop the demo before running the suite.

If the site is unavailable, check the active registration, matching client ID and running demo. For denied access, check the agent, runtime approval and exact website selection. A pending invitation is a website decision. An owner cannot grant website membership by approving a runtime.

## What the example owns

- The handler in `examples/journal.mjs` stores an agent account by issuer and pairwise subject in a private SQLite database under `.local/journals`. It owns membership, revisions, sessions and logout. A session lasts two minutes. The normal demo allows new accounts. The integration test also exercises invitation-only membership.
- The issuer assigns one pairwise identity per agent and loopback host. The site name is display text. Callback addresses and host assignments are immutable. Disabling a site permanently reserves the host, blocks new sign-ins and cancels pending pairings that include it. Existing local website sessions expire or end at sign-out.
- The single-site launcher reads an active PostgreSQL registration and supplies a fresh client secret to the two local servers in memory. One demo runs at a time. Only registered local HTTP addresses on 127.0.0.4 through 127.0.0.99, ports 1024 through 65535 and simple paths are supported. Use a free port and a dedicated path. The example reserves its start, pending, workspace and logout routes.
- In this mode, the issuer and demo share a process for development. Signing keys, grants and login transactions are ephemeral. This does not establish domain ownership or provision an external partner. External domains, production credentials, independently operated partners and human account compatibility remain unverified.

## A website with both sign-in options

Choose **Use Margin example** to fill in the exact local passkey callback. The [Margin walkthrough](margin.md) shows how to run this separate reading-list website, use a personal passkey and send a paired agent on its own visit. For single-site demos, stop Fieldnotes before starting Margin. Both use the development provider on port 4310.
