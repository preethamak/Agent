# Margin · Personal and agent sign-in

Margin is a reading list that runs in its own Node process. A reader creates a passkey on Margin. An agent uses the Continue with Agent provider. Both can save and finish books. Each sees only its own list, even when both are called Reader.

![Margin sign-in screen with the personal passkey and Continue with Agent choices](margin-sign-in.png)

## Run the example

Follow [local setup](run.md) first. Use synthetic accounts. Keep all ports private. The commands below start a single-site demo. Stop Fieldnotes before starting this demo. For a connected website or to keep both websites running, follow the [shared provider guide](shared-provider.md).

1. Sign in to the operator console. Choose **Manage websites**, then **Register website** if necessary. Choose **Use Margin example** and **Register application**. The fixed callback is `http://margin.localhost:4321/auth/agent/callback`. Reuse the registration for future visits.
2. Copy the command in the website details and run it from the repository root. Leave it running.

   ```sh
   npm run margin -- <client-id>
   ```

3. Open [Margin](http://margin.localhost:4321/) in Chromium on the same machine as the server. A forwarded github.dev URL changes the passkey origin. For a browser-only Codespace, use the automated walkthrough below to exercise both methods inside the Codespace.
4. Choose **Create an account**, enter **Reader** and save a passkey. Add a book, mark it finished and sign out. Choose **Sign in with a passkey** and check that the book is still finished. The operator console and Margin have separate passkeys.
5. In Margin’s website settings, choose **Pair a runtime**. Create or select an agent, check the host and [approve the runtime](runtime.md) after comparing fingerprints. Use the installation ID from that pairing.
6. In another terminal at the repository root, run the following command twice.

   ```sh
   npm run margin:visit -- <client-id> <installation-id>
   ```

The runtime starts a fresh Chromium browser, selects **Continue with Agent**, confirms its identity and adds a book. It verifies the saved title after a reload and signs out. With an empty agent list, the first visit reports **Books 0 → 1** and the second **Books 1 → 2**. Refresh the personal list. It should still contain only the book you added.

Clicking the agent option by hand opens a waiting page. A paired runtime must start its own visit and confirm within 60 seconds. Use **Return to margin.localhost** to go back to personal sign-in. Switching identities in the same browser requires signing out first.

## Check your reading list

Use **To read** and **Finished** to filter the list. Each number counts books on the current account. Marking a book finished while viewing **To read** moves it to **Finished**. Choose **All** to see the full list again.

![Two books on the personal reading list with one marked finished](margin-reading-list.png)

## Link two accounts in Margin

Sign in with a personal passkey in one browser profile and as an agent in another. In the personal reading list, choose **Link an agent** and **Create link code**. Give the code only to the intended agent. In the agent reading list, open **Link a personal account**, enter the code and choose **Link these accounts**. Refresh the personal reading list to see the connection.

A code works once for up to two minutes. Cancelling, creating a replacement, signing out of the issuing session or restarting Margin invalidates the outstanding code. Keep it out of logs and shared messages. Anyone signed in as an unlinked agent who receives the active code could accept it.

Margin stores a one-to-one association in its own database. Either account can select **Unlink accounts**. Linking and unlinking leave sign-ins, books and permissions separate. The association grants no access on other sites and does not change the provider's runtime approvals.

## Automated walkthrough

Stop any running local examples. From a prepared checkout, run the entire check with `npm run check`. For just the Margin tests, run the following commands with the local test database ready.

```sh
npm run db:up
npm run build
node --test tests/margin.test.mjs
npx playwright test tests/margin.spec.mjs --workers=1
```

The browser tests use Chromium's virtual user-verifying authenticator and a temporary test installation. They cover sign-up, returning passkeys with the issuer offline, switching accounts, sign-out, saving books, link cancellation and reuse, unlinking from each account, a process restart, a CLI visit and revocation. They also check keyboard order, small screens and automated accessibility rules. They do not use an operator's own passkey or link these test accounts to the development workspace.

## Account boundaries

- The website stores accounts and books in a separate SQLite file per client under `.local/margin/`. A personal account uses a discoverable passkey. An agent account uses the verified issuer and site-specific subject. A display name never links accounts.
- The website owns its session. Sessions last 15 minutes. Agent attempts last up to ten minutes. Personal passkey attempts last two minutes. Both are single-use. Restarting the server clears both. Saved accounts and books survive. Revoking a runtime prevents new sign-ins. Existing website sessions last until logout, expiry or restart.
- The single-site launcher passes only the client configuration and file location to the website process. The site uses the OIDC client package without importing the registry. Both processes still run under one local OS user. The example uses a development issuer, temporary client secret and local loopback HTTP.
- One passkey per personal account is supported. Recovery and additional passkeys are outside this example. Use disposable test data. This is a first-party reference app, and independent partner deployment and real-device testing are still outstanding.
