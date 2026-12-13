# Agent

Continue with Agent is a runtime-independent sign-in provider project. Each website controls what its agent accounts can do.

This branch includes a PostgreSQL agent registry, a Next.js operator console with passkeys and workspace teams, a local runtime connector and a button preview. A separate Chromium test performs a real OIDC exchange with two local websites. The test issuer uses temporary signing keys and in-memory protocol state. Keep the preview private and use synthetic data.

- [Goal and milestones](docs/goal.md)
- [Run and test the project](docs/run.md)
- [Architecture and security boundaries](docs/architecture.md)
- [Development conventions and standards](AGENTS.md)

- [Pair a local runtime, rotate its key and revoke access](docs/runtime.md)
- [Register a local website and exercise sign-in with the Fieldnotes example](docs/websites.md)
- [Try personal passkeys and Continue with Agent in Margin](docs/margin.md)
