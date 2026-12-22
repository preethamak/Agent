# Moving a website off the disposable beta

An issuer URL is part of the account identifier. A DNS change alone cannot transfer an account or a passkey. This procedure starts fresh accounts at the permanent issuer. Tell visitors which data will remain behind and when the beta will close.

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
