import { monitorWorker } from "../../../ops/monitoring/worker.mjs";
import handler from "vinext/server/fetch-handler";
export * from "vinext/server/fetch-handler";

const webWorker = {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const rehearsal = env.OPERATOR_ORIGIN === "http://localhost:3210";
    const internal = rehearsal && url.origin === "http://127.0.0.1:3210";
    if (url.origin !== env.OPERATOR_ORIGIN && !internal)
      return new Response("Unexpected host", { status: 421 });
    const response = await handler.fetch(request, env, context);
    if (url.pathname.startsWith("/_next/static/")) return response;
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
export default monitorWorker(webWorker, "console");
