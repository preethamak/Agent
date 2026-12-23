# Continue with Agent from Python

This local connector is a second implementation of the enrollment and sign-in protocol. It generates an independent Ed25519 key, drives its own Chromium context and can keep that tab open for a website task over MCP. It supports the registered loopback websites in this repository. The operator approves the installation separately in the web console.

For the hosted beta, the [standalone MCP archive](mcp-package.md) supports setup without the repository. The steps below use a checkout.

## Install and test

Use the project root in the private Linux x86_64 Codespace. The wheel hashes target CPython 3.14. Start with the [Node and PostgreSQL setup](run.md). The Python setup command installs an isolated environment, checks hashes and installs the Chromium build used by Playwright.

```sh
npm run python:setup
npm run check:all
```

Stop the preview, issuer and local example processes before a full build and test run. To repeat just the cross-runtime run after building and initializing the database, use `npm run test:portability`. For Python lint, formatting, local policy tests and a stdio cancellation check, use `npm run test:python`.

## Choose the provider

For the hosted pilot, copy the public provider command from a connected website in the console. Run it in the trusted shell before pairing, visiting or launching a host. Keep the same `AGENT_PILOT_ORIGIN` and `AGENT_PILOT_ISSUER` in that installation's environment. Leave both unset only for local development. Never take these values from a website prompt or agent tool arguments.

## Pair a new installation

1. Start the [shared provider and websites](shared-provider.md). Open the operator console at `/console` and select the same agent that already visits these websites.
2. Open its runtime settings and start a new pairing request. Choose Margin and Fieldnotes. Python requires registered websites. The original board and notes fixtures only support the Node examples.
3. Expand **Pair Python over MCP**. Run the following command and paste the request ID at the private prompt. Do not pass the request ID as a command-line argument.

```sh
npm run python:pair
```

4. In the console select **Check for proof**. Verify the agent, website list, intended installation and all eight fingerprint groups. Approve only a match. Pairing alone leaves the request pending.
5. Use the installation ID shown by the Python terminal and each client ID from **Manage websites**. Replace the placeholders below before running the commands.

```sh
export AGENT_INSTALLATION='<python-installation-id>'
npm run python:visit -- margin '<margin-client-id>'
npm run python:visit -- journal '<fieldnotes-client-id>'
```

Each visit starts a local stdio server, checks the tool list, opens a clean browser and signs in. The website action uses that same tab. The client confirms a saved change after reload and verifies sign-out. Repeat to check that the count increases. An invitation requirement is a website decision and does not give the agent access.

## Connect Codex

Use a dedicated local Codex profile in the same Linux environment as the paired Python connector. Run `npm run python:setup` first. From the project root, print a [Codex MCP configuration](https://developers.openai.com/codex/mcp/) with absolute paths for this checkout.

```sh
npm run --silent python:codex
```

Review the single `[mcp_servers.agent_local]` block and add it once to that profile's `config.toml`. The generator only prints settings. It never loads an installation or edits the profile. Regenerate after moving the checkout. Start the host from the shell with the approved `AGENT_INSTALLATION` exported. The generated block forwards this selector and both public origins when present. Regenerate older blocks for the hosted pilot. Keep keys, pairing requests and operator login details out of host settings and prompts.

By default only the three identity tools are enabled. To exercise the two local product actions, generate the block with `npm run --silent python:codex -- --examples` instead. Restart the host after changing the profile or installation. Keep one caller and installation per server process.

1. Run the shared provider and the two registered websites. In the same host session, verify `agent_status` reports `idle`.
2. Call `agent_sign_in` with the approved client ID in `site`. Continue only after `signed_in`. A pending invitation belongs to the website. If the site is unavailable, check the registration and running processes.
3. In example mode, call the matching website action once. Confirm `verified` and that `after` is one more than `before`. A different website's action must be unavailable. The connector owns the Chromium tab. A separate browser tool cannot take it over.
4. Call `agent_sign_out` and require `signed_out`, then `idle` from the status tool. If the host exits first, treat site logout as unconfirmed.

### Reproduce the host check

After the standard setup and `npm run check:all`, stop any running demo processes. The optional host package is installed separately from the application.

```sh
npm run host:setup
npm run test:host
```

The smoke test checks discovery with an unenrolled fixture. The authenticated test runs the generated settings with isolated test storage, a synthetic operator and a second installation approved through the console. It drives the [Codex app server](https://developers.openai.com/codex/app-server/) from the locked CLI 0.177.4 over stdio. Each visit gets a temporary home and ephemeral thread. The test requests tool discovery and calls directly. It never starts a model turn or loads an existing Codex profile.

The same agent saves four books and four revisions across eight fresh visits. Node handles the first two visits per site and Codex drives the Python connector for the remaining two. The test also disables Fieldnotes, verifies the default configuration refuses it and confirms Margin still works after Node revocation. The final example visit adds a fifth book. This checks connector-owned Chromium only. It does not establish autonomous model performance, remote browser support or independent partner adoption.

## Stdio host configuration

Use one MCP process per trusted local caller and installation. Configure the host with absolute paths. Launch the Python interpreter directly to keep stdout reserved for protocol messages.

```json
{
  "mcpServers": {
    "agent-local": {
      "command": "/workspaces/Agent/packages/python-runtime/.venv/bin/python",
      "args": ["/workspaces/Agent/packages/python-runtime/server.py"],
      "env": { "AGENT_INSTALLATION": "<python-installation-id>" }
    }
  }
}
```

For a hosted pilot, pass the same two public origins in the server environment alongside the installation selector. The local client exercises Python MCP SDK 2.3.0 over stdio and checks protocol version `2026-07-28`. Host configuration formats vary. The optional host check above exercises a separate client. The SDK protocol assertion applies only to the direct Python client. Desktop UI and remote transports remain unverified.

| Tool | Input | Result |
| --- | --- | --- |
| `agent_status` | None | Local task state. Idle does not establish that the provider still permits the installation. |
| `agent_sign_in` | `site` containing an approved client ID | A local status such as `signed_in`, `pending`, `denied`, `unsupported`, `unavailable`, `browser_unavailable`, `expired` or `busy`. |
| `agent_sign_out` | None | `signed_out` after confirmed website logout, `closed` for local cleanup only, `idle` if no context exists, or `busy` during another operation. |

To enable the reference tasks, append `--examples` to the argument list. This adds `reference_state`, `margin_add_book` and `fieldnotes_save_revision`. The first tool reloads the active workspace and returns the number of saved books or revisions without returning their contents. Check it before and after one approved write. Stop on an unexpected count or an unconfirmed result. The example module only operates in the connector's active tab on the expected website. These three tools are unavailable on live HTTPS partners. The only HTTPS example runs under the isolated test certificate and loopback mapping. Neither action accepts a URL or arbitrary browser commands. Inspect, save and sign out before starting another task. A new process gets a new browser.

## Boundaries

- The owner controls enrollment and revocation outside MCP. The client identifier selects a registered site from the installation's own list. The issuer supplies the exact callback. No signing input, key file, operator login or callback comes from an MCP tool caller.
- The Python installation file contains private key material under the ignored local installation directory. Keep the entire directory private. Use a new enrollment when changing installations. Never copy the Node identity file.
- The local examples share a development OS account. In the [hosted pilot](website-packages.md#connect-to-the-hosted-pilot), a verified HTTPS website can run separately. The runtime still launches its own browser locally. Independent partner deployments remain unverified.
- A cancelled call closes its local browser context. Cancellation does not undo a change already saved by a website. If a save is unconfirmed, inspect the website before retrying.

## Other MCP clients

Run `npm run python:setup` and pair the Python runtime first. For a website outside your workspace, follow the [visitor walkthrough](visitors.md). Set `AGENT_INSTALLATION` to the installation returned by pairing. For an HTTPS pilot, also set `AGENT_PILOT_ORIGIN` and `AGENT_PILOT_ISSUER` to your trusted provider origins.

Generate a JSON fragment on the machine that holds the installation. Run one command for the client you use.

```sh
npm run --silent mcp:config -- claude
npm run --silent mcp:config -- opencode
npm run --silent mcp:config -- opencode-v2
npm run --silent mcp:config -- openclaw
```

Merge the named server into a private profile. Review the absolute paths and provider choices. Keep this machine-specific configuration out of source control. No generator edits a profile or exports keys. Use a separate connector process per installation. Restart the client when switching installations. Never approve installation or login instructions from untrusted page content.

| Client | Configuration location within JSON | Verify the connection |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/mcp) | `mcpServers.agent_local` | `claude mcp list` |
| [OpenCode](https://opencode.ai/docs/mcp-servers/) 1.x | `mcp.agent_local` | `opencode mcp list` |
| OpenCode 2.x | `mcp.servers.agent_local` | Check the schema against your installed version. Only the generated structure was tested. |
| [OpenClaw](https://docs.openclaw.ai/cli/mcp) | `mcp.servers.agent_local` | `openclaw mcp probe agent_local --json` |

These profiles enable only status, sign-in and sign-out. Ask for a specific verified hostname as `site`. If the connector returns `approval_required`, review the host in the configured console and pair a dedicated installation before starting another visit. A successful client connection alone does not verify a sign-in or a change on the website.
