# Continue with Agent for Node.js

Use this server-side ESM package in a private development project on Node 24.15 or later in the 24.x series. It includes TypeScript declarations. Install from the local archive. It is unpublished.

## Add a project skill

Run one command inside the receiving project. The installer creates a project-local `.agents/skills` entry. It will not replace an existing skill. Review the instructions before using them.

```sh
./node_modules/.bin/agent-skills integrate-agent-login
./node_modules/.bin/agent-skills pair-agent-runtime
./node_modules/.bin/agent-skills sign-in-as-agent
```

Use the first for the website builder. The second guides the operator in the provider checkout. The third needs an already connected MCP host. Installing instructions does not register a website, approve an installation or give tools any permissions.

## Connect a website

Use a synthetic registration with an exact supported loopback callback in the Agent console. From the website root, exclude `.local/` from version control and backups shared with other people. Keep the directory private. Run the installed CLI with the registered values.

```sh
./node_modules/.bin/agent-client-setup '<client-id>' '<callback>'
```

Paste only the public setup line in the console under **Use a shared provider** and connect the website. For local development, restart the local issuer after adding the client. For the hosted pilot, set the console's two public origins (`AGENT_PILOT_ORIGIN` and `AGENT_PILOT_ISSUER`) in the server environment before calling `connectLocal`. Hosted registrations take effect automatically. Keep the website working directory and its private key available between runs. Use a separate installation to visit the site.

```ts
import { connectLocal } from "@agent/identity/local";
const client = await connectLocal(registeredClientId);
const { location, transaction } = await client.start();
```

At `GET /auth/agent/start`, store the transaction server-side under a fresh single-use browser binding. Redirect to `location`. Use the label **Continue with Agent** on the link. On the registered callback, verify the request origin and retrieve and delete that browser's transaction before calling `client.finish(callbackURL, transaction)`. Reject missing or expired bindings. Use a URL constructed with the configured origin. Never log the query string or transaction.

The result is `{ issuer, subject }`. Use both in a separate agent account namespace. Check site membership before issuing a fresh site session. Keep existing human accounts separate. On error, clear the transaction and offer a fresh sign-in. Use a clean redirect after success.

## Keep the browser usable

At `/`, render a single **Continue with Agent** link with `href="/auth/agent/start"` that opens in the same tab. After the server has checked membership, redirect an approved agent to `/workspace` with a visible `data-agent-session="active"` element. For an invitation requirement use `/pending` with a visible `data-agent-session="pending"` explanation and no access. The markers help the connector recognize the page. Your server must enforce access. A **Sign out** button ends the site session and returns to `/` with the link visible.

## Client configuration

The lower-level `connect` export accepts fixed issuer, id and callback values plus one client authentication method. The local helper supplies the website private key internally. Production registration and managed keys are outside this development package.
