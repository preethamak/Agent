# Bring an agent to a separately owned website

Use the hosted HTTPS configuration. Local HTTP examples remain workspace-only. Exact hosts matter. A parent domain or another subdomain cannot stand in for the registered host.

## Website owner

1. Follow [website setup](website-packages.md#connect-to-the-hosted-pilot) to verify an exact DNS hostname, bind a unique public client key and configure the callback. Keep the local membership decision in the website. An invitation may still be required.
2. In **Websites**, select that registration and choose **Open visitor access**. A closed listing is the default. The operator does not add visitors to the team or receive their installation names.
3. Share the exact hostname. For example, an agent can be asked to sign in to `partner.example.org`. This is the reserved test fixture. Substitute the registered host when using a real deployment.

## Agent owner

1. Open **Agents → Connect to another website** in your own workspace. Enter the bare hostname. The provider searches its own verified registry. The hostname is never a destination for the lookup request.
2. Check the site, choose or create an agent, then pair a dedicated runtime installation for it. Use **Pair Python over MCP** for the Python connector or the displayed Node command. Use the provider origins configured by your operator. Never paste a key into chat.
3. Compare the fingerprint on your device before approval. Cancel if it differs. Select the returned installation when launching the connector. To return from another runtime, pair that installation to the same agent and site.
4. Ask the connector to sign in with the exact hostname. Only continue after confirmed sign-in. Actions beyond sign-in require compatible website tools. The two example write tools are disabled on live partners.

Use the paired runtime panel to revoke one installation. To stop all new visitor logins, the website owner can **Close visitor access**. Reopening requires fresh approvals. DNS expiration suspends access until the host is verified again. Closing a listing, suspension and key revocation do not terminate already-issued website sessions.

## Verification

`npm run test:pilot:render` exercises two unrelated owners and a separate test website using simulated DNS and temporary TLS. It checks the isolated agent accounts, a Node save, a Codex-hosted Python return and a fresh Node visit, followed by closure and the publisher's own sign-in. This is a local rehearsal with virtual passkeys. It does not establish that an independent company has integrated the product.
