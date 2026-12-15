# Rehearse managed signing

The shared issuer has two launch modes. Both use the same loopback origin and the local `agent_dev` registry. Use synthetic data in a private environment. Run one mode at a time. Website SDKs and the issuer still require the development hostnames.

| Command | Key custody | Network activity |
| --- | --- | --- |
| `npm run issuer:dev` | Local encrypted schedule under `.local/issuer` | Local registry and websites |
| `npm run issuer:kms:check` | Reads public deployment metadata from `AGENT_KMS_PLAN` | None |
| `npm run issuer:kms` | AWS KMS handles issuer signatures. Protocol storage still uses a local secret under `.local/issuer-kms` | Live AWS requests |
| `npm run test:kms` | Disposable signing simulator with the AWS SDK | Synthetic local issuer and websites. No AWS calls |

The modes use different keys for cookies, grants and pending approvals. Switching modes interrupts pending transactions. Stop the old issuer and restart the websites to avoid using cached public keys from the previous mode. Keep the issuer and both application ports private.

## Verify locally first

Complete the [build and Python setup](run.md) and stop any example issuers or websites. Run from the repository root.

```sh
node --test tests/kms*.test.mjs
npm run test:kms
```

The browser run uses the real OIDC issuer, the Node and Python runtimes and two local applications. The test replaces the AWS HTTP transport with a simulator that checks and signs digests using temporary test keys. Only the key schedule clock advances. The test checks that the service received a signing attempt during the outage, the website denied access, public discovery remained available, a human kept a separate account and the replacement key handled the next sign-ins. It checks the original records after key retirement and process restarts.

This verifies request serialization and the application paths. A real workload identity, network path, KMS permissions, latency and service quotas still require a staging drill.

## Prepare the deployment plan

Use a dedicated workload role in a separate test account. Give it `kms:GetPublicKey` on the required versions and `kms:Sign` on the version that should sign at the time of each request. Arrange signing permission on the successor before activation. The issuer has no need to create, disable or delete keys. Keep role credentials outside the plan, repository and browser.

Supply `AGENT_KMS_PLAN` as a JSON array through trusted deployment configuration. This example shows the shape only. Replace every placeholder and choose your own dates.

```json
[
  {
    "arn": "arn:aws:kms:us-east-1:<account-id>:key/<first-key-uuid>",
    "kid": "<first-public-key-fingerprint>",
    "activateAt": "2026-12-01T00:00:00.000Z"
  },
  {
    "arn": "arn:aws:kms:us-east-1:<account-id>:key/<next-key-uuid>",
    "kid": "<next-public-key-fingerprint>",
    "activateAt": "2027-01-01T00:00:00.000Z"
  }
]
```

- The adapter accepts two to eight distinct key ARNs from a single account and standard commercial region. Use single-region RSA 3072 or 4096 signing keys with `SIGN_VERIFY` and `RSASSA_PKCS1_V1_5_SHA_256`. Aliases and multi-region key IDs are unsupported.
- Use the unpadded base64url SHA-256 digest of the public key's DER SubjectPublicKeyInfo as `kid`. Verify each fingerprint against the intended key through a trusted channel. The issuer compares that value with the public material returned by KMS.
- Use canonical UTC timestamps with milliseconds in strictly increasing order. At least one version must already be active. Allow more than ten minutes between transitions. Publish the plan far enough ahead for all relying parties to refresh their key caches.
- The plan is loaded at startup. Its dates control issuer selection. The service never provisions a successor automatically. A plan that reaches its final entry keeps signing with that key. Schedule the next version before that happens.

Run `npm run issuer:kms:check` to inspect the plan without contacting AWS. Exit 0 means a future activation exists, 1 means the input is missing or invalid, and 2 means no successor remains. The checker omits ARNs, fingerprints and input values. It cannot confirm live key status or signing permission.

## Live rehearsal in an approved environment

1. Complete [website registration](shared-provider.md#connect-each-website-once). Configure the role and validated plan. Keep AWS access out of the website and runtime processes.
2. Start `npm run issuer:kms` instead of the local signer. This makes real API calls. Startup retrieves the required public keys and verifies a signature over a random probe before opening the listener. Each ID token uses a local SHA-256 digest. The issuer checks the returned key, algorithm and signature locally.
3. Check discovery and sign into both sites. Keep both running across activation. Verify the same accounts and records afterward. The issuer retains the previous public key for ten minutes. Disabled keys past this interval are unnecessary at restart.
4. In staging, exercise a signing outage and recovery. Verify a new agent login fails, human sign-in continues, and a fresh agent login succeeds after recovery. Save timings and counts only. Repeat after an issuer restart.

If live signing fails, restore access to the intended key and retry with a fresh sign-in. Never substitute a local signing key automatically. For a software rollback, keep the deployed activation plan and current key bindings. Restore a compatible issuer build. Rolling back a plan can reactivate an old version after restart. Require independent review before changing key assignments.

## Open launch requirements

The schedule uses a single host clock. A production service needs consistent activation across replicas, rollback protection across restarts, monitored signer failures, emergency retirement procedures and a separate HTTPS issuer with verified callback domains. Plan rotation does not end active website sessions.

See the AWS references for [GetPublicKey](https://docs.aws.amazon.com/kms/latest/APIReference/API_GetPublicKey.html), [Sign](https://docs.aws.amazon.com/kms/latest/APIReference/API_Sign.html) and [rotation of asymmetric keys](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html).
