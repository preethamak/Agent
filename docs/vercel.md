# Run Continue with Agent on Vercel

Use one Next.js project for the website. The first release can serve the developer guide and interactive playground without a database. Hosted agent login needs a separate Node issuer and a shared PostgreSQL database. Keep the pilot restricted to synthetic data. Check [Hobby plan eligibility](https://vercel.com/legal/terms) before inviting external users. Do not enable paid resources for the rehearsal.

## Publish the developer preview

1. Import the production branch of this monorepo as a standalone **Next.js** project with root directory `apps/web`, Node.js 24.x and access to shared files outside the root. Keep the framework's install and build defaults. The single public mount is `/`. Use the existing project alias.
2. Enable [Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables). The production build uses `VERCEL_PROJECT_PRODUCTION_URL` to link to the approved Markdown guide. Arbitrary request headers and query strings cannot choose the guide. Keep `NEXT_PUBLIC_AGENT_ORIGIN`, `AGENT_VERCEL_CONSOLE` and all database settings unset for this stage.
3. Verify the homepage, button studio, docs, playground and setup guide. The console explains that account creation and passkeys are unavailable. The registry returns HTTP 503 while disabled. This response confirms the preview boundary and gives no evidence of real agent sign-in.
4. From a trusted checkout with the [local prerequisites](run.md), run the following separately. The first command builds a local production-mode preview, which replaces the current Next.js build. The second verifies the deployed project alias using a clean Chromium context. Replace the alias with your own. Neither command creates operator accounts. Run `npm run build` again before starting the regular local server.

```sh
npm run check:vercel
npm run check:vercel -- https://agent-wine-ten-57.vercel.app
```

The browser check confirms the simulated cancel, save and return flows, reads the copied prompts, compares the hosted Markdown with this checkout, and checks the console at 320 and 1280 pixels. The site stays noindex. Only the guide has an explicit crawler allowance. An unpublished sitemap returns 404.

## Keep services separate

| Component                             | Deployment                                                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                            | Public Next.js pages, server actions and the registry API on one origin                                                                   |
| `apps/issuer`                         | Independent Node service using `npm run issuer:pilot` on its own HTTPS origin. Its Vite build targets the experimental Cloudflare Worker. |
| `apps/margin`                         | Standalone example relying site for local acceptance tests                                                                                |
| Python, Java, Node and React packages | SDKs and clients consumed by integrators                                                                                                  |

No Vercel Services rewrites or bindings are required. Browsers, website backends and connectors must reach the pinned public issuer directly. The console and issuer share the registry with different database permissions. Keep issuer signing material out of the Next.js project. Keep partner callbacks and application data at the relying site.

## Prepare a restricted pilot on permanent hosts

1. Verify DNS and HTTPS for both names. Gate access to the console before enabling it. During the pilot make sure intended operators and connectors can reach the necessary routes and other users cannot register. The console flag alone does not enforce an invitation list. Passkeys depend on the final operator hostname. Website accounts depend on the exact issuer and subject.
2. Follow the [database preparation](cloudflare.md#prepare-the-environment) through the migrations and role grants. Skip Hyperdrive for Vercel. Use a dedicated console login and direct TLS endpoint or a provider-managed PostgreSQL pool that supports transactions. The Next.js process keeps up to two connections per warm pool. Check aggregate database limits before scaling. Apply the [separate issuer grants](free-pilot.md#connect-postgresql) and follow the [Node service setup](free-pilot.md#connect-the-issuer). Keep all signing keys and backups private.
3. Add these **Production-only** variables to the web project. Use the platform's secret settings for credentials. Keep them out of Preview, Development and client variables.

| Variable                                       | Meaning                                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------- |
| `OPERATOR_ORIGIN`                              | Exact web origin, for example `https://app.example.org`                         |
| `PILOT_ISSUER`                                 | Different issuer origin, for example `https://id.example.org`                   |
| `PGHOST`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Console PostgreSQL settings, with a bare server hostname and a restricted login |
| `PGPORT`                                       | Optional PostgreSQL port, default 5432                                          |
| `AGENT_VERCEL_CONSOLE`                         | Set to `1` last, once the access restriction, issuer and database are ready     |

4. Redeploy and verify both the permanent host and the temporary alias. The latter must still show the disabled console. A matching origin is required for browser actions. Database connections use certificate checks. Set `AGENT_PILOT_ORIGIN` and `AGENT_PILOT_ISSUER` in the issuer and trusted connector environments to match the respective web settings. Run `npm run pilot:ready` before a live rehearsal.
5. Rehearse backup passkey sign-in and lost-device removal, owner approval, a website task, a fresh-browser return and revocation with synthetic data. Verify recovery against a restored database before admitting an external tester. If anything fails, remove `AGENT_VERCEL_CONSOLE`, redeploy, restrict the issuer and verify that registration is closed. Retain identity keys and the database.
6. Keep `NEXT_PUBLIC_AGENT_ORIGIN` unset until the public site is approved for search. At release, configure the final verified HTTPS origin at build time and redirect the temporary alias to it. Check the canonical URLs, robots policy and sitemap. Console pages must remain noindex.

See the [launch review](production-readiness.md) for outstanding operational checks. Local tests and a successful website deploy cannot certify the hosted issuer, a physical passkey, or a partner integration.
