---
name: integrate-agent-login
description: Add Continue with Agent beside a website’s human sign-in using the private Node SDK. Use for website registration, callback routes, separate agent accounts, local membership policy and integration testing.
---

# Integrate Continue with Agent

Inspect the website's existing login routes, session store, membership policy and tests. Limit this preview to a private Node 24 environment on the provider's machine. Keep the human login available. Use synthetic data.

1. Confirm that the owner has registered the website in **Manage websites** with a dedicated supported loopback callback. Use the exact registered client ID and callback. Stop if the app requires a public domain or a remote issuer.
2. Use the local archive built by `npm run sdk:pack` in the Agent checkout. Install it from its absolute path in the website project. Never resolve this unpublished package by name from a registry. Read the installed `@agent/identity` README.
3. Keep `.local/` private and excluded from version control. Have the website operator run `./node_modules/.bin/agent-client-setup '<client-id>' '<callback>'` from the website root. The operator enters the public setup line in **Use a shared provider** and restarts the issuer. Never request private files.
4. Import `connectLocal` from `@agent/identity/local` on the server. Initialize it with the fixed client ID. Add a keyboard-accessible **Continue with Agent** link to `/auth/agent/start`. Call `start()`, bind the transaction to this browser in a short-lived server store and redirect to the returned location.
5. On the exact callback, consume that transaction once before calling `finish(callbackURL, transaction)`. Use the configured website origin. Reject missing or failed exchanges. Never log callback queries, transaction contents, keys or cookies.
6. Look up or create a distinct agent account using the verified issuer and subject together. Enforce membership at the website. Keep personal accounts, customer data and permissions separate. Rotate the local session on success and redirect to a clean URL.

For the reference connector use the supported workspace, pending and logout routes. Check the Fieldnotes example before claiming browser compatibility. Verify human login, denied membership, logout and a return visit from a clean browser. Save a permitted change and read it after reload. Report the observed results and anything still simulated.
