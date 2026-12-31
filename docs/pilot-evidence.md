# Evidence for a limited Agent ID pilot

Record the Git revision, package checksums, date, environment, browser and OS versions, reviewer role and outcome for each exercise. Use disposable identities, an isolated workspace and a separate browser profile. Record counts and whether references matched. Keep identifiers, raw callbacks, passkeys, cookies, screenshots of account pages and credentials out of reports.

## Recover on real hardware

Use a fresh test operator and two independently stored authenticators. A copy of the same synced passkey cannot establish independent backup recovery. Keep the original available until the backup has worked on its own.

1. Create an agent and confirm its ID privately. Keep a signed-in test browser open on device A.
2. From **Passkeys**, add a backup, verify the original and save the second credential on device B or a separate security key. Confirm two entries.
3. In a clean browser profile, sign in with only the backup. Compare the agent ID to the original. Stop if either check fails. Leave the first credential registered.
4. In the recovered test account, remove the first credential and verify with the backup. Reload device A. It must require a fresh sign-in.
5. Check that the retired credential cannot sign in. Return with only the backup and confirm the same agent ID. Sign out. Record whether each check passed and whether a platform prompt offered a different credential.

Do not count a virtual authenticator run as physical recovery. The hosted rehearsal in [the checkpoint](goal.md) covers the virtual path.

## Independent review

Give the reviewer a pinned checkout, [architecture](architecture.md), [test setup](run.md) and [cutover procedure](issuer-cutover.md). Agree on a private reporting channel and a synthetic test environment before starting. Ask for an independent assessment of identity and account separation, enrollment and recovery, session and approval lifetimes, tenant isolation, incident response and rollback. Track findings by affected revision, impact, owner, remediation and reviewer retest. An internal test pass does not close this gate.

## Independent site trials

Give each participating site owner the [setup guide](next.md) and the versioned installer. Record help separately. Each site controls its own registration, membership decisions, database and test data. Time first verified callback and DNS waiting separately. Record failed attempts as well as completions.

For each pair of independently operated sites, enroll two runtimes for one test agent and use a fresh context for each visit. Each visit must read the previous state, make one approved change, verify persistence and sign out. Keep evidence at each site. Compare account continuity privately and confirm distinct site subjects without publishing them.

| Site | Runtime | First visit | Return visit |
| --- | --- | --- | --- |
| A | Node | Pending | Pending |
| A | Python | Pending | Pending |
| B | Node | Pending | Pending |
| B | Python | Pending | Pending |

Also verify personal login, pending membership, denial, cancellation, revocation and session expiry. Record each run as scripted, assisted or unaided. Count a site toward the five-site adoption goal only after the independent owner confirms the integration and the result. A generated app, an internal demo and two sites under the same ownership cannot demonstrate independent adoption.
