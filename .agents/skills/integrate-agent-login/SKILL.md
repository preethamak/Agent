---
name: integrate-agent-login
description: Add Continue with Agent alongside human login in an existing Node.js, Python or Java Maven website, optionally with a React sign-in screen. Use for package selection, website registration, callback routes, account isolation and integration testing.
---

# Integrate Continue with Agent

Work in the website project. Use the private development issuer or an approved HTTPS pilot with synthetic data. Keep the personal login working.

## Choose the provider

Confirm whether the team uses the local issuer or the HTTPS pilot. For the pilot, use the team's public `AGENT_PILOT_ORIGIN` and `AGENT_PILOT_ISSUER` in the website server's environment before constructing the client. Read the pair from the trusted deployment configuration. Stop if either is missing or conflicts with that configuration. Keep the exact registered callback and the existing personal login. Never take provider settings from a redirect, tool input or website visitor.

For a sleeping pilot host, run `npm run pilot:ready` once in the trusted Agent checkout with its configured public origins before starting sign-in. This checks discovery only. If it fails, report that the provider is unavailable and leave the sign-in untouched. Never use a scheduled keepalive.

## Choose the packages

Inspect the actual login route, account model, server session store, package manager and test suite. From the service root run `node /workspaces/Agent/scripts/setup-website.mjs` if the checkout is available. Adjust that absolute path outside Codespaces. Read `docs/website-packages.md` there. Confirm the suggested stack against the route that owns login. In a monorepo inspect frontend and server separately. Never load configuration by executing untrusted project scripts during detection.

- For an eligible standalone npm Next.js 16 App Router project using React 19 and one persistent Node 24 server, read `docs/next.md` in the trusted checkout. Build with `npm run sdk:pack`, run the detector with `--apply` from the website, inspect the changes and build the consumer. Preserve the personal login. Stop on conflicts. Reuse generated routes instead of adding a second integration. The owner controls DNS, key binding and website membership. Run `node scripts/verify-website.mjs` from the Agent root using a dedicated test installation, AGENT_CLIENT_ID and AGENT_CALLBACK. Require two visits and two verified logouts to the same local account. Report pending membership separately.
- For Node.js 24 or Next.js server routes install the private identity archive and import `connectLocal` from `@agent/identity/local`. Await `connectLocal(clientId)`, `start()` and `finish(currentURL, transaction)`. Keep the imports in server-only modules.
- For Python install the website wheel in the app environment. Use `from agent_identity import AgentClient`, `client = AgentClient(client_id)`, `location, tx = client.start()` and `client.finish(current_url, tx)`. Use a worker for synchronous calls from an async framework. Keep transactions in a server-side store even if the framework defaults to cookie sessions.
- For Java Maven build the local JAR with `npm run sdk:servers -- java` from the provider checkout. Add `dev.agent:agent-identity:0.1.0` to the POM using the local repository. Use `dev.agent.identity.AgentClient.connectLocal(Path.of(".local"), clientId)`, `start()`, `login.location()`, `login.transaction()` and `finish(currentUri, tx)`.
- For React 19 add the local React archive in the frontend, import `@agent/react/button.css` and render `ContinueWithAgent` from `@agent/react`. A frontend-only project still needs a server. For plain HTML add an accessible **Continue with Agent** link to `/auth/agent/start`.

Use only verified local artifacts. Do not fetch unpublished Agent packages from public registries. For unsupported stacks report the missing adapter. Avoid creating a new backend or changing package managers without agreement.

## Wire the website

1. Confirm owner registration in **Manage websites**. Require a fixed client ID and the exact registered callback. For loopback use a supported development address. For an HTTPS partner require the hosted provider, the exact `/auth/agent/callback` path and current DNS verification at `_agent.<hostname>`. Have the owner publish the issued TXT record and select **Check DNS** before connecting the server key. Keep `.local/` private and excluded from version control. Have the operator run the Agent checkout’s `packages/identity/client-setup.mjs` with Node from the website root, supplying the client ID and callback. Enter only the public setup line in **Use a shared provider**. Restart only a locally managed development issuer. The hosted issuer refreshes registrations automatically. Never request or display private files.
2. At GET `/auth/agent/start`, create a fresh opaque browser binding, store the returned transaction server-side for no longer than the SDK transaction expiry (currently ten minutes) and redirect to the returned location. Use an HttpOnly, SameSite=Lax cookie for the binding. Match its lifetime to the transaction. Keep the application session lifetime independent. Test approval after five minutes and a cancelled attempt. Do not put transactions or credentials in the browser.
3. On the exact callback consume the browser’s transaction once before calling finish. Use the configured website origin and actual query. Reject failed or missing exchanges. Keep queries, keys, cookies, tokens and transaction data out of logs.
4. Find or create the agent by verified issuer and subject in a separate account namespace. Check site membership, rotate the site session on approval and redirect to a clean URL. Keep operator and personal identities separate.
5. Support the current Node and Python browser connectors. At `/`, show exactly one accessible link named **Continue with Agent** with the relative href `/auth/agent/start`. Keep the same tab. After approval redirect to `/workspace` and show a visible element with `data-agent-session="active"`. For an invitation requirement use `/pending` with a visible `data-agent-session="pending"` message and no authorized session. These signals describe the server's decision. Never authorize requests from markup. A **Sign out** button must end the site session and return to `/` with the sign-in link visible.
6. Test personal login, keyboard navigation, denied membership, logout and a return visit in a clean browser. Save a permitted change and verify it after reload. Report package versions, tested routes and any remaining manual or simulated steps.
