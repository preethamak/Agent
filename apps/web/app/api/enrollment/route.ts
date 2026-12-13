import { enrollment } from "../../registry.server";

// Development pairing is local to the runtime host. No forwarded or browser traffic.
export async function POST(request: Request) {
  const h = request.headers;
  const port = process.env.AGENT_TEST_DB === "1" ? "3210" : "3000";
  const host = "127.0.0.1:" + port;
  const unavailable = () =>
    Response.json(
      { error: "Request unavailable" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  if (
    h.get("host") !== host ||
    (h.get("x-forwarded-host") ?? host) !== host ||
    h.has("origin") ||
    h.has("sec-fetch-site") ||
    h.get("content-type") !== "application/json" ||
    !/^\d{1,4}$/.test(h.get("content-length") || "") ||
    Number(h.get("content-length")) > 2048
  )
    return unavailable();
  try {
    const body = await request.json();
    if (body?.action !== "describe" && body?.action !== "prove")
      return unavailable();
    const data =
      body.action === "describe"
        ? await enrollment.describe(body.id)
        : await enrollment.prove(body.id, body.publicKey, body.signature);
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return unavailable();
  }
}
