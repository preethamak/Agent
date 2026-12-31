# Moving a website off the disposable beta

An issuer URL is part of the account identifier. A DNS change alone cannot transfer an account or a passkey. This procedure starts fresh accounts at the permanent issuer. Tell visitors which data will remain behind and when the beta will close.

## Check the candidate issuer before draining traffic

Set `AGENT_PILOT_ORIGIN` to the intended console origin and `AGENT_PILOT_ISSUER` to the intended issuer origin. Use bare HTTPS origins without trailing slashes. From a trusted checkout with dependencies installed, run `node scripts/check-issuer.mjs`. Run it separately for the original registration before a rollback.

The command reads discovery metadata and the same-origin public signing key document. It rejects redirects, an issuer mismatch, unexpected endpoint origins, missing SDK capabilities and incompatible key records. A nonzero result means the metadata check failed. Leave traffic unchanged while investigating. A successful result only checks published metadata and key fields. Verify an actual callback, signed identity, return visit, recovery and logout separately before switching traffic.

## Before the switch

1. Record each site's current issuer, callback, client ID, owner and rollback contact. Keep credentials out of the record. Confirm the site's human sign-in and the private staging gate work with agent sign-in disabled.
2. Provision the permanent issuer and console on owned HTTPS hosts. Give them independent signing material, database access and passkey relying party configuration. Update human OAuth callbacks and verify recovery with two owner devices.
3. Register the staging site afresh, complete DNS verification and provision its own server credential. Pin the new issuer and exact callback. Scope account lookup to the verified issuer and subject together. Never merge by display name, email or matching subject alone.
4. Test with two unrelated visitors. Save a record, return to the same account, then verify the other visitor has a separate workspace. Check cancellation, delayed consent, denial after revocation, and logout. Verify what happens to an existing site session separately. Repeat human sign-in and staging access checks.

## Release and rollback

1. Stop new beta sign-ins. Drain outstanding attempts for the maximum configured transaction lifetime or explicitly invalidate them. Keep each callback bound to the issuer where the attempt started.
2. Switch one verified production site. Repeat the staging checks with disposable records. Record the commit, deployment ID, UTC time and outcomes without recording tokens. Stop on any account mismatch, unexpected access or human login regression.
3. On failure disable agent sign-in, invalidate affected sessions at the website and restore the previous verified configuration only if the beta is still supported. Keep both account namespaces distinct. Leave human login available.
4. After the rollback window, revoke obsolete site credentials, disable beta callbacks and follow the disclosed retention policy. Require separate review and explicit proof of control of both accounts before offering any future data transfer.

## Controls in the Next.js 0.3.0 template

Run these commands from the website root using the site's local client ID and private database. For a source directory use `src/app`. Deploy the updated routes and server modules together. Older generated sites need a manual upgrade and database backup first. The first upgrade clears unbound agent sessions, invitations and unfinished attempts. Accounts and preferences remain. Ask agents to sign in again.

1. Run `node app/_agent/members.mjs traffic drain` to block new attempts. Existing sign-ins can finish and current sessions continue. Poll `node app/_agent/members.mjs traffic status` until `attempts` reaches zero. It counts callbacks still exchanging a code.
2. Run `node app/_agent/members.mjs traffic pause` to cancel any remaining attempts and invitations and close agent sessions. This retains local accounts and preferences. It does not disable human sign-in or remove provider installations.
3. Use a separate registration and database for the new issuer. The first attempt binds this store to an issuer and exact callback. Verify the new site before allowing visitors.
4. Use `node app/_agent/members.mjs traffic resume` on the original registration to reopen the same site during rollback. Canceled sessions and attempts stay invalid. Visitors must sign in again.
