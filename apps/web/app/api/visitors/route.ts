import { allowConsole } from "../../platform.server";
import { websites } from "../../registry.server";

// The connector asks the configured provider. Never fetch a caller-supplied URL.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex",
  };
  if (!allowConsole(request.headers))
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  try {
    const host = params.get("host");
    const site =
      host && params.size === 1 ? await websites.discover(host) : null;
    return site
      ? Response.json({ id: site.id, host: site.sector }, { headers })
      : Response.json({ status: "unavailable" }, { status: 404, headers });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
