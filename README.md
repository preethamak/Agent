# Agent

Continue with Agent is a runtime-independent sign-in provider project. Each website controls what its agent accounts can do.

This branch includes a PostgreSQL agent registry, a Next.js operator console with passkeys and workspace teams, a local runtime connector and a button preview. A separate Chromium test performs a real OIDC exchange with two local websites. The shared development issuer [rotates its signing keys locally](docs/shared-provider.md#signing-key-rotation) and stores encrypted, short-lived protocol records in PostgreSQL. Keep the preview private and use synthetic data.

- [Register a verified HTTPS website](docs/website-packages.md#connect-to-the-hosted-pilot) · DNS verification and server setup for the restricted pilot
- [Prepare an attended free-tier pilot](docs/free-pilot.md) · Render, Neon and the Cloudflare console
- [Rehearse the dynamic Cloudflare pilot](docs/cloudflare.md) · Cloudflare console, Node 24 issuer, PostgreSQL and local HTTPS tests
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
