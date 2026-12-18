# Agent monitoring

The Cloudflare issuer and web console wrap their existing fetch handlers. The Node pilot entry point loads the issuer HTTP observer. Clients, SDKs, MCP tools and sign-in protocols are unchanged. The observer uses a fixed category, HTTP status where available, stage and optional commit ID. No raw exception messages, OIDC parameters, headers, credentials, request or response bodies are serialized. The tradeoff is that Sentry cannot show a full stack trace.

Use Sentry Developer and Doppler Developer with no paid overages. Use Doppler project `agent` only for the monitoring DSN. A config-scoped read-only service token can read that entire config. Keep other credentials in their current stores. The DSN is the only setting fetched. Each isolate or process suppresses repeats for 15 minutes per component and stage, and honors Sentry rate limits. This cannot guarantee the monthly shared quota.

## Configure

- Set `SENTRY_DSN` in the project's `stg` and `prd` configs. Development can stay disabled.
- For the Node pilot, set `SENTRY_ENVIRONMENT` to `staging` or `production` and supply the matching scoped service token as `MONITORING_DOPPLER_TOKEN` in the issuer host's secret settings. The token is removed from the process environment at startup. A failed lookup disables reporting for this process. Restart after rotation. Pre-injected server-only `SENTRY_DSN` also works when no token is supplied.
- For Workers, inject the matching token as `DOPPLER_TOKEN` only into a deployment step. Run `node ops/monitoring/worker-bindings.mjs staging "$dir/bindings.json"` with a new path in a private temporary directory, then unset the token. Use the equivalent production argument for prd. Supply the resulting JSON via Wrangler's `--secrets-file` alongside the existing Worker configuration for each service. If there is already a secrets file, merge without dropping existing bindings. Delete the temporary file after deployment. Never send the Doppler token to either Worker.
- Verify with `node --test ops/monitoring/monitoring.test.mjs` and the project's Worker builds. With the scoped token temporarily injected as `DOPPLER_TOKEN`, use `node ops/monitoring/doppler.mjs verify staging` and confirm the fixed verification event in Sentry. This checks the integration independently of live user traffic.
- To disable, remove the deployed DSN and corresponding token bindings, revoke the service tokens and restart the Node process. Leave the issuer keys and database settings untouched.
