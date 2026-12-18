// Observe only the outcome. Never pass OIDC requests, tokens or errors to Sentry.
import { report } from "./sentry.mjs";

export function monitorWorker(worker, area) {
  return {
    ...worker,
    async fetch(request, env, ctx) {
      if (!env?.SENTRY_DSN) return worker.fetch(request, env, ctx);
      function observe(status) {
        try { ctx.waitUntil(report(env, area, status)); }
        catch { /* Expired contexts must not affect authentication. */ }
      }
      try {
        const response = await worker.fetch(request, env, ctx);
        if (response.status >= 500 && response.status < 600) observe(response.status);
        return response;
      } catch (error) {
        observe();
        throw error;
      }
    },
  };
}
