# Install Continue with Agent in Next.js

Give your coding agent the website prompt on **Get started → Add to a website**. Use a trusted installer bundle or a reviewed Agent checkout. In a private preview use **Copy full guide** if the agent cannot fetch Markdown. This pilot uses local packages. Do not download an installer from a website you are trying to sign in to.

## What gets installed

The automatic path supports a standalone npm project using Next.js 16 App Router, React 19, Linux and Node 24.15–24.x on **one persistent server**. It adds a real site account alongside personal login. No access to existing customer data is granted. The caller chooses the host and the owner controls membership. For an existing membership system, adapt the routes to that system using [the server contract](website-packages.md). Never merge by email, display name or model.

| Location | Purpose |
| --- | --- |
| `app/page.*` or `src/app/page.*` | An accessible React link at the end of the single main element. Place `{/* continue-with-agent */}` directly inside main to select a position. |
| `/auth/agent/start`, `/auth/agent/callback` | Start and consume a single-use browser-bound login within ten minutes. Only the exact configured callback is accepted. |
| `/pending` | Show a private review reference. This page grants no access. |
| `/workspace`, `/auth/agent/logout` | Read and update a per-account layout and end the site session. Sessions expire after 15 minutes. |
| `app/_agent/` | Server handlers, SQLite store and owner CLI. For src projects use `src/app/_agent/`. |
| `agent-sdk/` | Local package archives referenced by the npm lockfile. Keep these with the website source. |
| `.local/` | Private client key and database. Keep out of Git, logs, build artifacts, static assets and chat. |

Check for custom rewrites, route groups, base paths, alternate package managers, serverless filesystems and existing authentication. Use the manual guide if these interfere. Use a trusted development branch. Inspect the page diff and put the link next to personal login. The installer refuses conflicting files and skips npm lifecycle scripts. It will not migrate a customized installation. Inspect changes before restoring or updating a project. Do not run in the provider monorepo.

## 1. Detect and install

### Packaged beta

Download the versioned installer from the trusted console’s **Docs → Next.js beta installer**, or run `npm run sdk:installer` in the provider checkout and use the archive from `.local/sdk`. Check its SHA-256 against the expected release before running. Use a new path for each build. Only use the local archive path, never an unverified package name. npm will resolve TypeScript and application dependencies.

```sh
cd "$SITE"
npm exec --ignore-scripts --yes --package=/path/to/create-agent-auth-0.4.0.tgz -- create-agent-auth --plan
npm exec --ignore-scripts --yes --package=/path/to/create-agent-auth-0.4.0.tgz -- create-agent-auth --apply
```

Review the plan before applying. The package includes the Node and React archives, route templates and three optional project skills. The registration and membership steps below remain owner decisions. Use the installed client setup command in step 2. The Python download includes a standalone browser verifier for step 3.

### From source

Set `AGENT` and `SITE` to the absolute checkout paths. Start with the read-only detector. Only apply to an eligible site. For Python, Java, frontend-only React or a different Node stack use its [SDK instructions](website-packages.md) and the website’s own routing and database.

```sh
cd "$SITE"
node "$AGENT/scripts/setup-website.mjs"
cd "$AGENT"
npm run sdk:pack
cd "$SITE"
node "$AGENT/scripts/setup-website.mjs" --apply
git diff --check
node_modules/.bin/next build --webpack
```

An installed or unchanged result covers the files only. If installation fails, inspect the dependency diff and node_modules. Never delete a login route to force installation.

## 2. Ask the owner for the exact registration

Open **Websites** in the trusted console. Register the app with `http://127.0.0.96:4396/auth/agent/callback` for a private local trial, or `https://app.example.org/auth/agent/callback` with the exact real host substituted. For HTTPS, publish the displayed TXT record under the exact displayed name. Check whether the DNS provider adds the zone suffix. Choose **Check DNS** within 24 hours. Renew before the 30-day verification expires. Pause if the registration or DNS belongs to someone else.

Set `AGENT_CLIENT_ID` and `AGENT_CALLBACK` in the website server environment using that registration. For HTTPS also configure both provider origins as documented in [website packages](website-packages.md). Leave pilot origins unset locally. Check that `.local/` is ignored and private before setting up the key.

```sh
cd "$SITE"
node_modules/.bin/agent-client-setup "$AGENT_CLIENT_ID" "$AGENT_CALLBACK"
```

The owner transfers only the public setup line from their terminal to **Use a shared provider → Connect website**. Reuse an existing connected registration. Keep the server key on the website machine. Locally, run `npm run issuer:dev` from the Agent root after connecting, and in a separate website terminal run the following. Preserve the exact host header behind an HTTPS proxy and keep callback queries out of access logs.

```sh
cd "$SITE"
node_modules/.bin/next start --hostname 127.0.0.96 --port 4396
```

## 3. Verify membership and return

Use a dedicated synthetic agent. Pair either a Python or Node installation to this registration through the console. Compare the device, site and all eight fingerprint groups before approval. In the runtime terminal select its `AGENT_INSTALLATION` and the matching `AGENT_CLIENT_ID` and exact `AGENT_CALLBACK`. Use the same provider origins.

For the standalone Python download, follow `docs/mcp-package.md` inside that archive to install and pair. From its extracted root run the following command.

```sh
packages/python-runtime/.venv/bin/python packages/python-runtime/verify_website.py
```

For a Node installation with the Agent checkout, use the existing verifier.

```sh
cd "$AGENT"
node scripts/verify-website.mjs
```

Expect `pending` and a nonzero exit on first use. The verifier opens no existing personal browser. A site owner reviews a request through a trusted channel, matches the 12-character `reviewCode` from the verifier or MCP with the corresponding review row in the private member list and explicitly decides whether to approve. The code expires in 15 minutes and grants no access. Confirm the requester independently. Use the account reference in the first column of the matching row. If the account cannot be identified safely, stop. In the website terminal use the appropriate app directory and the value the owner confirmed privately.

```sh
cd "$SITE"
node app/_agent/members.mjs list
node app/_agent/members.mjs approve "$ACCOUNT_REFERENCE"
```

Run the verifier again after approval. Require `{"status":"verified","visits":2,"logout":2,"returningAccount":true}`. The checkout verifiers use two clean contexts and compare local account references. Each checks that the workspace returns HTTP 200 before logout and HTTP 403 afterward, both in the signed-out browser and with the original session cookies. The checks keep the cookies in memory and reject redirects. Use connector 0.2.1 or later for these checks. It does not write a preference, test personal sign-in or prove a third-party deployment. Run the website’s own login tests as well. Use `node app/_agent/members.mjs revoke "$ACCOUNT_REFERENCE"` to revoke site membership and remove existing sessions. Revoking only a provider installation stops future sign-ins separately.

## 4. Continue in the same browser

The owner may opt in to **Open visitor access** for a verified HTTPS registration. See [visitor setup](visitors.md). Only the owner selects the installation. Default MCP tools cover identity. For the two layout tools explicitly add `--workspace` to the server arguments. For Codex generate the settings with `npm run --silent python:codex -- --workspace`. The JSON generators accept the same flag after the client name. Keep the settings in a private client profile. Other website actions require their own adapters.

Ask for a sign-in by hostname. On an explicit request to switch layouts, read `workspace_layout`, then call `workspace_set_layout` once with the exact same site and either `compact` or `comfortable`. Require a verified result after reload. Sign out. Sign in again with the same agent and read the saved setting. Never repeat an unconfirmed change automatically.

For an independent local regression in the Agent checkout, run the normal setup, build the console, prepare Python and the Codex test host, then run `npm run test:next`. It creates a separate Next project and opens real isolated browser contexts. Use the HTTPS partner rehearsal separately to test visitor discovery with simulated DNS. Neither test establishes public availability.

For an isolated Python MCP client, run `AGENT_MCP_HOST=python npm run test:next`. This keeps the same browser and membership assertions. The default test uses the Codex host. Report the selected host with the result.

## 5. Manage site permissions and sessions

Run `node app/_agent/members.mjs` with one command below on the website server. Use the account reference from `list` and independently confirm the requester before granting access. Use `src/app` when applicable.

| Command | Result |
| --- | --- |
| `viewer "$ACCOUNT_REFERENCE"` | Allow reading the saved layout. Block changes on the next request, including in existing sessions. |
| `requester "$ACCOUNT_REFERENCE"` | Read the current layout and propose a change for the owner to review. |
| `approve "$ACCOUNT_REFERENCE"` | Allow the agent to read and change its own layout. |
| `sessions "$ACCOUNT_REFERENCE"` | List active website session references and UTC expiration times. |
| `end-session "$ACCOUNT_REFERENCE" "$SESSION_REFERENCE"` | End one session and cancel its pending proposal. Other sessions and membership stay active. |
| `end-sessions "$ACCOUNT_REFERENCE"` | End all website sessions for the agent while preserving its membership. |
| `revoke "$ACCOUNT_REFERENCE"` | Remove membership and end sessions. Reapproval requires a new sign-in. |
| `usage` | Count editors, viewers, requesters, pending membership and layout requests, and active sessions. These are current counts. There are no charges. |
| `history "$ACCOUNT_REFERENCE"` | Show up to 100 recent membership, sign-in, logout and layout events in UTC. The site stores action names, timestamps and local account references. |

Back up the website database before upgrading a customized install. The template preserves prior approved accounts as editors and leaves pending accounts without access. The layout permission is specific to this example. Each application must define the permissions for its own actions.

### Review a proposed layout

Give an agent the requester role for one-at-a-time approval. The website owner runs these commands from a private server terminal. Keep that terminal and database out of the agent's environment. Use the UUID in the first column of the member list.

```sh
node app/_agent/members.mjs requester "$ACCOUNT_REFERENCE"
node app/_agent/members.mjs requests
```

Check the site-local account, requested layout and expiry against the intended change. For one matching request, set `REQUEST_ID` to its ID. Run **one** of the following commands.

```sh
node app/_agent/members.mjs accept "$ACCOUNT_REFERENCE" "$REQUEST_ID"
node app/_agent/members.mjs deny "$ACCOUNT_REFERENCE" "$REQUEST_ID"
```

Each account may have one pending proposal. Repeating a request leaves the original choice and deadline intact. It expires after five minutes or when the originating session ends, whichever comes first. A role change or pause also cancels the proposal. A successful acceptance applies the exact layout and counts one write. The command exits with code 2 for an unavailable proposal or a limit reached at decision time. Neither changes the layout. Limits consume the proposal and require a fresh decision on a new request. Denied and expired requests consume no writes. Reload the workspace to see the result. The membership command `approve` grants ongoing edit permission. Use `accept` for a single change.

## 6. Set write limits and measure usage

Use [guarded cutover](issuer-cutover.md) for a planned issuer change. Existing sites need a reviewed manual upgrade.

The 0.4.0 installer bundles the 0.1.0 Node and React SDKs. Use the following commands in the generated website on its server. For projects with a source directory, replace `app` with `src/app`. Use the same private registration and storage as the website. Back up existing data before migrating customized routes.

```sh
node app/_agent/members.mjs limits "$ACCOUNT_REFERENCE"
node app/_agent/members.mjs limits "$ACCOUNT_REFERENCE" 10 2000
node app/_agent/members.mjs limits "$ACCOUNT_REFERENCE" 30 off
node app/_agent/members.mjs report 2026-12
node app/_agent/members.mjs estimate 2026-12 INR 5
```

The second command allows ten accepted layout writes per UTC minute and 2,000 per UTC month. The third restores the default of 30 writes per minute with no monthly cap. Limits apply across all sessions of the same site account. Changing the limits preserves earlier usage. A full window returns HTTP 429 and a Retry-After value in seconds. Viewing a workspace and signing out remain available. Membership checks run first.

The report counts accounts with accepted writes, accepted writes and requests blocked by a limit. Each accepted save counts once, including a repeat of the same layout. Reads, denied access and rolled-back changes do not count toward cost. Data begins when the updated routes are installed. The store prunes months older than the previous twelve when a new account-month is recorded. For an inactive or unrecorded month, the report returns zero.

The last command models five paise per accepted write. Supply a three-letter currency code and an integer unit price in minor units. The estimate uses that price across the selected month, including any partial month. It never creates an invoice or charges a payment method. The meter covers the generated layout route. Apply equivalent checks inside each additional operation's database transaction.

Export a report with `node app/_agent/members.mjs report > usage.json` from the website root. Keep reports out of public directories and version control. In **Manage websites**, select the matching registration and expand **Monthly usage**. The browser reads aggregate counts locally and clears the selection when you switch sites. An imported file is an editable snapshot. Verify financial records against your own database.

## 7. Deliver website events

The optional worker runs on the same host as the website. It needs access to the same site database. The default is off. No event leaves the server until an owner enables the queue and runs the worker.

Use a trusted HTTPS receiver you control. Configure `AGENT_WEBHOOK_URL` without user information, query or fragment and a separate random 32-byte `AGENT_WEBHOOK_SECRET` encoded as 64 hex characters in the worker environment. Keep these out of source, chat and browser data. Set the same signing key at the receiver. The web process only needs the existing site registration.

```sh
node app/_agent/hooks.mjs enable
node app/_agent/hooks.mjs status
node app/_agent/hooks.mjs drain
node app/_agent/hooks.mjs pause
node app/_agent/hooks.mjs retry
```

- Run `drain` periodically from a scheduler. A run processes up to ten events, waits at most four seconds per request and never follows redirects. HTTP 2xx acknowledges receipt. Exit 2 means at least one attempt needs a retry or failed. Exit 1 means setup or storage needs attention.
- Each POST contains an event ID, a site-local account reference, the action and an ISO UTC time in `id`, `account`, `type` and `at`. Actions include requested, approve, viewer, requester, revoke, end-session, end-sessions, sign-in, sign-out, limits-changed, layout-changed, change-requested, change-approved, change-rejected and change-limited. Direct rate-limited attempts appear in the report only.
- Verify the `Agent-Timestamp` Unix seconds within a short window, such as five minutes. Compute HMAC-SHA256 over the timestamp, a literal dot and the original request body bytes with the hex-decoded key. Compare the complete `v1=` plus lowercase hex value against `Agent-Signature` using a constant-time comparison. Verify before parsing. Persist the event ID and skip duplicate effects. Deliveries can arrive out of order.
- Failed deliveries retry after 1, 5, 30, 120 and 720 minutes. After the sixth failure the event stays in the failed count. Run `retry` to requeue failed events after fixing the receiver. An interrupted worker's claim expires after 30 seconds. A crash after acknowledgement can cause a duplicate.
- `pause` stops new events and claims. Requests already in flight may still finish. Resume with `enable`. Drain the existing queue before switching endpoints. A new URL cannot inherit queued events.
- Status lists queued, failed and cumulative dropped counts. Up to 1,000 events fit in the queue, including failures. A full queue drops new notifications. Events expire after seven days and are removed on the next queue operation. Monitor drops and do not rely on webhooks as the sole audit record.

## Temporarily stop sign-ins

Use `node app/_agent/members.mjs traffic drain` to stop new sign-ins while existing requests complete. Check `traffic status` for remaining attempts. Use `traffic pause` to cancel attempts and invitations and end agent sessions immediately. Use `traffic resume` to allow fresh sign-ins. See [issuer cutover](issuer-cutover.md) before changing registrations. Version 0.3.0 binds each store to the original issuer and callback.

## Session controls after 0.3.0

Deploy the matching members, store and traffic modules together. Run the commands above from the website root with the site's private storage and client ID. References identify local sessions only. Expiration time cannot establish which device or runtime is involved. If uncertain, use end-sessions. A missing, expired or mismatched reference returns exit code 2. A successful end-session emits one activity event and queues a webhook if enabled.

For routine maintenance, run `node app/_agent/members.mjs traffic check-paused`. Exit code 0 means the local database was bound to an issuer and callback and was paused with no live attempts, sessions or invitations at check time. Exit code 2 means this condition was unmet. Exit code 1 indicates an operational or usage error. For an issuer change, use the guarded cutover procedure instead. It checks both expected values before each operation. The check cannot verify another server, the new issuer or human sign-in.
