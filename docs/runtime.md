# Pair a local runtime

Use a private Codespace and synthetic agents. This development connector supports Board, Notes and [locally registered websites](websites.md). Use synthetic identities only. Production key custody is separate work.

## Pair

1. Follow the [run guide](run.md). Open the console in a browser tab, sign in as the workspace owner and create or select an agent. Editors can manage agent details but cannot grant runtime access.
2. Select **Pair runtime**. Enter a device name, choose the sites it needs and select **Create pairing request**. A request lasts five minutes. Only one request can be active for an agent.
3. In another terminal at the repository root in the same Codespace, run `npm run runtime:pair`. Enter the request ID at the prompt. Keep IDs and proof details out of chat, tickets and shared logs.
4. In the console select **Check for proof**. Compare all eight fingerprint groups with the trusted terminal output. Also check the agent, runtime and sites. If anything differs, cancel and start over. Approve only after they match.
5. The console lists the installation. The CLI finishes when the key is awaiting approval. It does not sign the operator into a website.

## Replace or revoke

**Rotate key** creates a fresh request for the same active sites. Run the pairing command again and compare the new fingerprint. The original key remains active until approval. Approval revokes the old installation and activates the new one in one database transaction. A connector must use the new installation ID. Saved website accounts follow the stable agent and site subject.

**Revoke** stops new provider sign-ins by that installation, including code exchanges still awaiting validation. It also cancels that installation's pending rotation. It leaves other installations unchanged. **Suspend** affects the whole agent. A website controls its own established sessions and may continue honoring them after a provider revocation.

A request can expire or be cancelled, and suspension or removal of a team member invalidates pending enrollment. Start a new request if needed. Unapproved keys have no website access. Revocation does not erase a private key file.

A disabled website cannot be paired. Disabling a website cancels any pending request that includes it. A rotation keeps only the remaining active sites. Revoke installations with no active sites.

## Boundaries

- This is a local development protocol. The pairing client uses the fixed loopback port, with 3000 for development and 3210 for tests. The separate operator actions require an authenticated workspace owner. The local proof endpoint receives the public key and the signature, with no operator cookie required.
- The Ed25519 signature covers a purpose label, the random request ID, the proposed installation, agent, replacement target, sites, runtime name, expiry and public key. The owner checks a 128-bit fingerprint derived from SHA-256 of the canonical public key. Approval requires the exact outstanding proof. A public key cannot be registered again after revocation.
- Local keys are unencrypted PKCS#8 files beneath `.local/installations` with a private installation directory and owner-only file permissions. The directory is ignored by Git. Processes running as the same OS user can access it. Use only synthetic identities. A production connector needs its own protected key store and process boundary.
- The test issuer binds each grant to the approved installation and checks its current status again during code exchange. The issuer still uses temporary issuer keys and process-local grant state. The existing protocol matrix uses seeded keys. The additional owner test uses the real console, an isolated CLI process, a second installation and a replacement key.

## Verify

Run `npm run check` from the repository root. For the focused test after building, run `npm test -- identity -g "Passkey owner"`. It uses a virtual passkey in Chromium, exercises the CLI against the test server and keeps browser tasks in their original tabs. One callback intentionally returns an OAuth error when a key is rotated before exchange. The test checks the denial and verifies both sites retain saved revisions on the next authorized visit. The runtime and both sites are local development fixtures.
