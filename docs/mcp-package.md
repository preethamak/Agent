# Run Agent ID with an MCP host

The standalone archive contains the Python connector, pairing tool, dependency lock and three optional project skills. It runs on Linux x86-64 with CPython 3.14. The website and the agent run separate software. Install this connector on the computer that will run the agent.

## Install in a private directory

Download the archive from the Agent ID console and verify its SHA-256 against the trusted release. Use a new, persistent directory outside a website, shared folder or source checkout. The setup command installs pinned dependencies and downloads Chromium. No Node.js installation or repository checkout is needed.

```sh
umask 077
mkdir -m 700 "$HOME/agent-mcp"
tar -xzf agent-mcp-0.2.0.tgz -C "$HOME/agent-mcp" --strip-components=1
cd "$HOME/agent-mcp"
bash scripts/setup-python.sh
```

For the hosted beta, set the two provider origins from your trusted Agent ID console in the pairing shell and in the environment inherited by the MCP host. Use these beta values only with the existing Agent ID pilot.

```sh
export AGENT_PILOT_ORIGIN=https://agent-wine-ten-57.vercel.app
export AGENT_PILOT_ISSUER=https://agent-issuer.vercel.app
```

## Pair and connect

Select an agent and the intended websites in the console. Start pairing. In the private directory run the command below, then enter the pairing request ID at the terminal prompt.

```sh
packages/python-runtime/.venv/bin/python packages/python-runtime/enrollment.py
```

Compare all eight fingerprint groups, agent, device and websites in the console before approving. Supply the printed installation ID as `AGENT_INSTALLATION` to the host. Keep the private installation files under `.local/python-installations` on this computer. Never paste them into chat or copy them to a website. Keep the directory when updating the executable.

Configure a dedicated stdio server with these settings. Replace the home directory with the actual absolute path. Pass the three environment variables explicitly if the host filters its environment.

| Setting | Value |
| --- | --- |
| Command | `/home/you/agent-mcp/packages/python-runtime/.venv/bin/python` |
| First argument | `/home/you/agent-mcp/packages/python-runtime/server.py` |
| Optional second argument | `--workspace` for the generated Next.js layout tools |
| Environment | `AGENT_PILOT_ORIGIN`, `AGENT_PILOT_ISSUER`, `AGENT_INSTALLATION` |

The default tools are `agent_status`, `agent_sign_in` and `agent_sign_out`. Check the exact website with `agent_status` before requesting sign-in. Follow owner review when required. The optional workspace tools read and update the layout of the generated site only. Confirm a permitted change from a fresh browser and sign out when done. Remove the host configuration and revoke the installation at the console when retiring a device.

The optional skills are under `.agents/skills/` in the archive. Review them before adding them to your own project. The skills cannot grant access or complete owner approval.

## Verify a generated website

Use a dedicated test installation paired to that registration. In the extracted connector directory set `AGENT_INSTALLATION` to that installation ID, `AGENT_CLIENT_ID` to the website ID and `AGENT_CALLBACK` to its full registered callback. Keep the configured provider origins. No checkout or MCP host is required.

```sh
packages/python-runtime/.venv/bin/python packages/python-runtime/verify_website.py
```

On first use, `pending` exits with code 1. Show the review code privately to the website owner, who independently confirms the agent and grants a site role. Repeat the check after approval. A passing result contains `verified`, two visits, two logouts and `returningAccount` set to true. Each visit opens a fresh browser, checks the workspace account and confirms HTTP 403 after logout. This creates sign-in activity but never changes the layout.

For `check_registration` confirm the exact issuer, website ID and callback. For `check_account` or `check_logout` stop and ask the website owner to check account continuity or session termination. The report leaves local account identifiers out of the output.

## Changes requiring approval

With the Next.js 0.3.0 requester role, `workspace_set_layout` can return `approval_required`. The `layout` field is the current saved value. The `requested` field is the proposal and `request` is the website's review reference. Tell the owner which change is pending and keep the session open. The owner reviews the proposal in the private website terminal. No MCP tool can approve it.

Use `workspace_layout` to read the saved value again after the owner responds. This read never submits another proposal. If the saved value is unchanged and the request is gone, report that the change was not applied. The reason may be denial, expiry or a limit. Sign-out cancels the originating session's pending request. Never automatically retry a proposal or an unconfirmed write.
