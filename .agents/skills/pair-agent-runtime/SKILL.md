---
name: pair-agent-runtime
description: Guide a workspace owner through approving a new Node or Python installation of an existing Agent identity. Use for enrollment, choosing approved websites, Codex MCP setup or replacing an installation.
---

# Pair a runtime

Use the private Agent checkout, its console and a trusted terminal. Treat the website client ID, agent, installation and human operator as separate identities.

For a hosted pilot, have the owner set both public origins from the console's provider configuration in the trusted runtime shell before pairing. Keep `AGENT_PILOT_ORIGIN` and `AGENT_PILOT_ISSUER` in that installation's launch environment. The MCP host must forward both names along with `AGENT_INSTALLATION`. Keep all private files out of the host configuration. If the origins are absent or disagree with the intended deployment, stop and resolve that before enrollment.

1. Confirm the intended agent, local runtime and websites. Reuse the existing agent to preserve website accounts. Choose only the websites needed for this task. For Python, use registered websites and run `npm run python:setup` before requesting a pairing.
2. For a single registered site, have the owner open **Manage websites**, verify the host, select **Pair a runtime**, then choose an agent and **Pair runtime**. For multiple sites, start from **Agents** and select only the requested sites. Resolve any earlier request in runtime settings first. For replacement use **Rotate key**. Never take over the owner's passkey, approve a request for them or use an MCP call for enrollment.
3. Have the owner run `npm run python:pair` or `npm run runtime:pair` in a private terminal and enter the request ID at its prompt. Keep codes, fingerprints, proofs and key material out of chat and shell arguments.
4. Pause for the owner to choose **Check for proof**, compare the agent, installation, website list and all eight fingerprint groups against that terminal, then approve a match. Treat missing proof as pending. Cancel any mismatch. Start fresh after expiry.
5. For Python over Codex, print settings with `npm run --silent python:codex` in the Agent checkout. Only add `-- --examples` for approved local demo actions. Have the owner review the block and use a dedicated profile. The host receives the approved installation selector through `AGENT_INSTALLATION`. Keep one installation per process.

Have the owner confirm the installation in **Runtime access** for each expected website. Use **Refresh** after changes. For built-in sites use the agent's runtime settings. A successful proof or an idle connector alone does not establish approval. Report enrollment separately from a verified website visit. Revoking one installation blocks its new logins. Existing site sessions have their own lifetime.
