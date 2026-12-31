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

## Guarded cutover for the updated Next.js template

Use this procedure with the new template. Older sites need a reviewed upgrade first. Back up the site database and keep the original registration available for rollback. Run from the website root, using `src/app` in place of `app` for a source directory. Set `AGENT_CLIENT_ID` for the **original** registration. Set `OLD_ISSUER` and `OLD_CALLBACK` from its trusted registration record, independently of the database you are checking.

```sh
node app/_agent/members.mjs cutover status "$OLD_ISSUER" "$OLD_CALLBACK"
node app/_agent/members.mjs cutover drain "$OLD_ISSUER" "$OLD_CALLBACK"
```

Drain blocks new attempts while existing callbacks finish. Check status until attempts reach zero. Review the remaining sessions and invitations before pausing. Pause ends them and cancels pending changes tied to those sessions. Accounts and saved preferences remain.

```sh
node app/_agent/members.mjs cutover pause "$OLD_ISSUER" "$OLD_CALLBACK"
node app/_agent/members.mjs cutover check-paused "$OLD_ISSUER" "$OLD_CALLBACK"
```

Require exit code zero and `pausedAndClear: true` from the final check. Each command compares the exact issuer and callback inside the same transaction as the operation. Exit 2 signals a blocked operation or an incomplete check. Exit 1 indicates invalid arguments or a storage error. Stop on any failure. For `attempts_pending`, wait for the callback to finish or expire and check status again. The older `traffic` commands remain available for maintenance and do not perform these registration checks.

Use a separate registration and database for the new issuer. Verify login and return there before opening traffic. For rollback, first stop the replacement, then reopen the original registration with the original client ID and database.

```sh
node app/_agent/members.mjs cutover resume "$OLD_ISSUER" "$OLD_CALLBACK"
```

A resumed site requires fresh authentication for canceled sessions. These commands do not migrate identities, change DNS, move passkeys or revoke provider installations.
