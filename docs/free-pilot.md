# Run an attended pilot on free plans

For the standalone Next.js deployment and the temporary developer site, see [Run Continue with Agent on Vercel](vercel.md).

This setup runs the console on Cloudflare Workers. One Render web service runs the Node 24 issuer. Neon hosts a single PostgreSQL database. The console reaches it through Hyperdrive. The issuer connects directly over verified TLS with a separate login. Use synthetic data and invite only the intended teams.

## Before creating resources

- Confirm the final console and issuer names. Passkeys and returning accounts depend on these names. Do not issue accounts under a temporary host.
- After migration 009 and before inviting a team, [test backup sign-in and lost-device removal](run.md#add-a-backup-and-rehearse-a-lost-device) on the final console host using separate authenticators and a designated test account. Verify the previous browser session ends and agent identities persist.
- Check [Render Free](https://render.com/docs/free), [Neon Free](https://neon.com/pricing), [Workers](https://developers.cloudflare.com/workers/platform/limits/) and [Hyperdrive](https://developers.cloudflare.com/hyperdrive/platform/pricing/) against the workspace's remaining quotas. For a strict zero-spend test use a workspace with no payment method and no paid add-ons. Stop if signup, deployment, a quota extension or a plan change requires payment. Domain registration is separate.
- The Blueprint uses Singapore. Use a nearby Neon region when available. Use only the approved repository revision. Rehearse with `npm run test:pilot:render` and `npm run check:pilot` before connecting accounts. The first uses a local proxy and disposable database. The second checks configuration and performs a Cloudflare dry run.

## Connect PostgreSQL

1. Create a dedicated Neon Free project with a database owner and two separate, non-owner logins. Use SQL-created restricted roles for the application services. Do not grant either role administrative memberships. Keep passwords in the services’ secret settings.
2. Follow the [migration and console instructions](cloudflare.md#prepare-the-environment) through step 4. Use a direct Neon host with Hyperdrive and disable query caching. The migration owner performs schema changes. Only the console uses the Hyperdrive binding.
3. Run the following from the checkout in an authenticated migration shell. Replace `pilot_issuer` with the restricted issuer role. This script adds the required grants. It cannot remove excess privileges from a reused account. The Node issuer checks its effective permissions before opening the listener. If the login can read or change operator accounts, challenges, passkeys, pending key changes or sessions, startup fails. Check inherited roles and column grants too. Restart after changing permissions.

```sh
psql -X -v ON_ERROR_STOP=1 -v issuer_role=pilot_issuer -f deploy/issuer-grants.sql
```

## Connect the issuer

1. Follow [step 5](cloudflare.md#prepare-the-environment) once, keeping the original file and its encrypted backup outside the repository. Preserve the same file across restarts, key rotation and redeploys.
2. Select `deploy/render.yaml` as the Blueprint path for the approved branch. Review exactly one Free web service with automatic deploys disabled. Do not create an additional Render database. The local filesystem on the service is disposable.
3. Set `AGENT_PILOT_ORIGIN` and `AGENT_PILOT_ISSUER` to the same canonical HTTPS origins used by the console. Put the whole private JSON document into the secret value `AGENT_ISSUER_JSON` through a trusted operator interface. Never paste it into chat or commit it. Set `PGHOST`, `PGDATABASE`, `PGUSER` and `PGPASSWORD` for the issuer's direct Neon login. Avoid pooled hostnames. Leave the private listener's file settings unset.
4. Attach the final issuer domain to this service. Render terminates HTTPS. The app accepts issuer requests only for the pinned host with HTTPS forwarding. Its platform hostname can serve the minimal `/healthz` check. Health probes only indicate that the process started. Keep the issuer and console restricted during testing.
5. Release the [console](cloudflare.md#release-checks) and verify the configured hostnames before enrollment. Never point both the experimental Worker issuer and the Node service at the same name.

## Start a test session

Render Free can take around a minute to wake after 15 idle minutes. With only the two public origins configured, run `npm run pilot:ready` once before the first visit. It waits up to 100 seconds for compatible discovery metadata. It sends no credentials and starts no sign-in. Do not schedule it as a keepalive. If it fails, inspect service status before beginning a new transaction.

The issuer checks expiry on reads. At startup and on demand during traffic it deletes expired protocol records in bounded batches. It runs no background cleanup queries while idle. Check real idle time and consumption in Neon. Other clients and Hyperdrive can affect usage.

Record first and returning visit times separately. Repeat the eight-visit test and the revocation and human-login checks from the [pilot goal](goal.md). Verify a real partner TXT record and confirm the owner wants to keep the integration before counting external adoption. If service limits interrupt sign-in, stop the pilot and retain its database and signing material for recovery.
