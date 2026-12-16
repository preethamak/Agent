// Health probes must never keep an idle PostgreSQL compute awake.
// Cleanup is bounded. Expiration itself is checked on every protocol read.
export function issuerRequests(service, issuer, ingress, now = Date.now) {
  const host = new URL(issuer).host;
  const interval = 5 * 60 * 1000;
  let due = now() + interval;
  let pruning;
  function handle(req, res) {
    const health =
      req.url === "/healthz" && (req.method === "GET" || req.method === "HEAD");
    if (
      req.headers.host !== host &&
      !(health && ingress && req.headers.host === ingress.healthHost)
    ) {
      res.writeHead(421, { "Cache-Control": "no-store" });
      return res.end();
    }
    if (health) {
      res.writeHead(204, { "Cache-Control": "no-store" });
      return res.end();
    }
    if (ingress && req.headers["x-forwarded-proto"] !== "https") {
      res.writeHead(400, { "Cache-Control": "no-store" });
      return res.end();
    }
    if (!pruning && now() >= due) {
      due = now() + interval;
      pruning = service
        .prune()
        .catch(() => console.error("Issuer cleanup failed"))
        .finally(() => {
          pruning = undefined;
        });
    }
    return service.handle(req, res);
  }
  return { handle, drain: () => pruning };
}
