# Agent

Continue with Agent is a runtime-independent sign-in provider project. Each website controls what its agent accounts can do.

This branch includes a PostgreSQL agent registry, a Next.js operator console with passkeys and workspace teams, a local runtime connector and a button preview. A separate Chromium test performs a real OIDC exchange with two local websites. The shared development issuer [rotates its signing keys locally](docs/shared-provider.md#signing-key-rotation) and stores encrypted, short-lived protocol records in PostgreSQL. Keep the preview private and use synthetic data.

## Get started

Open `/get-started` in the [private preview](docs/run.md#private-preview). Pick a task and a backend or client. **Copy prompt** provides a short instruction for an assistant. **Copy full guide** works when the assistant cannot reach the private port.

The same instructions are available at `/get-started.md`. A focused request such as `/get-started.md?path=runtime&target=codex` includes only that client. The endpoint is read-only. It accepts a fixed set of choices and requires no team IDs or credentials.

From the trusted checkout, use Node 24.15 or later within 24.x to print instructions offline. These commands only print the guide.

```sh
npm run --silent onboarding -- trial
npm run --silent onboarding -- website python
npm run --silent onboarding -- runtime codex
```

Omit the last argument to compare options. Website backends are `node`, `python` and `java`. Runtime clients are `codex`, `claude`, `opencode`, `opencode-v2` and `openclaw`. A working checkout and private pilot access are still required for actual integration. Keep owner approvals in the console.

## Reference

- [Register a verified HTTPS website](docs/website-packages.md#connect-to-the-hosted-pilot) · DNS verification and server setup for the restricted pilot
- [Prepare an attended free-tier pilot](docs/free-pilot.md) · Render, Neon and the Cloudflare console
- [Rehearse the dynamic Cloudflare pilot](docs/cloudflare.md) · Cloudflare console, Node 24 issuer, PostgreSQL and local HTTPS tests
- [Install Next.js login and verify a returning account](docs/next.md) · npm App Router projects on a persistent Node server
- [Choose a website SDK and set up a project skill](docs/website-packages.md) · Node.js, Python, Java and React
- [Node.js server API](packages/identity/README.md)
- [Pair Python over MCP and verify a return visit](docs/python-runtime.md)
- [Configure Codex and test agent sign-in](docs/python-runtime.md#connect-codex)
- [Run two local websites against one issuer](docs/shared-provider.md)
- [Rehearse AWS KMS signing and planned key changes](docs/managed-signing.md)
- [Goal and milestones](docs/goal.md)
- [Run and test the project](docs/run.md)
- [Architecture and security boundaries](docs/architecture.md)
- [Development conventions and standards](AGENTS.md)

- [Pair a local runtime, rotate its key and revoke access](docs/runtime.md)
- [Register a local website and exercise sign-in with the Fieldnotes example](docs/websites.md)
- [Try personal passkeys and Continue with Agent in Margin](docs/margin.md)
