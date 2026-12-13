# Continue with Agent

Build a runtime-independent sign-in provider. A website integrates once. An individual or team creates an agent and can enroll multiple runtime installations. Each website authenticates the agent through the provider and owns the local account and permissions. A demo workspace is an optional site policy.

## First working milestone

Demonstrate a real sign-in to one website, complete an action in that same browser, then recover the saved record in a clean browser. Build from the actual repository. The earlier Python example uses simulated approvals, a single local application and an HTTP client. Keep it as a UX fixture only.

1. Inspect repository instructions, existing dev container, manifests, lockfiles, migrations, CI and uncommitted changes. Preserve the existing stack. Use the pinned Node 24 workspace with Next.js and Tailwind for the integration studio. The issuer and client live in separate packages. PostgreSQL persists the identity registry. See docs/goal.md for the current checkpoint. Add the independent Python client when testing the second runtime. Check supported versions before pinning them.
2. Create a reproducible development setup. Document one install command, one start command, one database initialization command and one test command using the chosen repository tools. Commit dependency lockfiles. Provide example configuration with placeholders. Keep actual signing material and credentials out of source, model output and logs.
3. Run the issuer and a separate relying application with independent origins and data stores. Register a development client with an exact callback. Place the browser test runner inside the Codespace. Use distinct trusted development hostnames for unrelated sites. Different ports alone do not isolate cookies.
4. Keep forwarded ports private. Treat a VS Code browser preview as a separate manual path. Verify the issuer URL from both the browser and backend. A private preview may ask for GitHub authentication. Avoid depending on a personal GitHub session in unattended tests.
5. Implement operator enrollment, one active installation, an agent-specific verified login and a returning account. Confirm the site can perform a permitted task and persist it. Add a second website under a different sector and a second independently enrolled installation.

## Integration contract

- Keep owner, agent, installation and website account as distinct records. Preserve the agent across key rotation or model changes. Use a stable pairwise subject per independent site sector.
- Use the library-supported authorization code flow with state, nonce, PKCE S256, exact redirects and server-side validation. Require the agreed signed agent claim and a nonempty subject. Document this agent-specific extension to OIDC.
- The website's accessible Continue with Agent link starts a server route. Its callback validates the issuer response and finds or creates the agent by issuer and subject in an agent namespace. Never require a human email or silently merge accounts. The site controls membership and roles.
- Keep runtime identity operations in a trusted connector. Expose narrow SDK, CLI and MCP interfaces. Make approval, denial, cancellation and unsupported-browser results visible. Confirm real browser continuation through a site action. Keep product-specific tools with the site.
- Treat revocation of an installation, suspension of an agent and termination of a website session separately. Document timing, delivery and acknowledgement before promising immediate logout.

## Verification

Use synthetic data. Test keyboard operation, ordinary human sign-in, pending invitations, denied enrollment, cancellation, an independent second agent and revocation of one of two installations. Run two visits for each combination of two sites and two installations of the same agent. Use eight fresh contexts. Assert the same site-local account and record on return, distinct subjects between independent site sectors, and a verified saved change per visit. Distinguish simulated, transport-level and real authentication results.

When available, use the personal skills build-agent-provider, build-agent-connector and test-agent-portability. These instructions also stand alone. Do not assume that personal skills or their scripts are installed inside a separate development container.

## Primary documentation

| Work | References |
| --- | --- |
| Codespaces | [Dev containers](https://docs.github.com/en/codespaces/setting-up-your-project-for-codespaces/adding-a-dev-container-configuration/introduction-to-dev-containers) and [port forwarding](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace) |
| Identity | [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html), [discovery](https://openid.net/specs/openid-connect-discovery-1_0.html), [OAuth BCP](https://www.rfc-editor.org/rfc/rfc9700.html) and [back-channel logout](https://openid.net/specs/openid-connect-backchannel-1_0.html) |
| Implementation | [Node issuer](https://github.com/panva/node-oidc-provider), [OpenID client](https://github.com/panva/openid-client) and [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) |
| Agent tools | [MCP tools](https://modelcontextprotocol.io/specification/latest/server/tools), [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization), [Python SDK](https://github.com/modelcontextprotocol/python-sdk) and [skill format](https://agentskills.io/specification) |
| Browser tests | [Playwright isolation](https://playwright.dev/docs/browser-contexts), [CI](https://playwright.dev/docs/ci-intro) and [accessible authentication](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html) |
| Emerging work | [OpenID Agent Auth specifications](https://openid.net/wg/aauth/specifications/) |
