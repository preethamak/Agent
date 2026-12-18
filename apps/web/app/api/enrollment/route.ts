import { workerOrigin, allowConsole } from "../../platform.server";
import { enrollment } from "../../registry.server";

// The connector submits a public proof. Only the operator can approve it.
async function readBody(request: Request) {
  const stream = request.body?.getReader();
  if (!stream) throw new Error("Missing proof");
  const bytes = new Uint8Array(2048);
  let length = 0;
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    if (length + value.length > bytes.length) {
      await stream.cancel();
      throw new Error("Proof too large");
    }
    bytes.set(value, length);
    length += value.length;
  }
  return JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)),
  );
}
export async function POST(request: Request) {
  const h = request.headers;
  const local =
    process.env.AGENT_TEST_DB === "1" ? "127.0.0.1:3210" : "127.0.0.1:3000";
  const expected =
    workerOrigin === "http://localhost:3210"
      ? "http://127.0.0.1:3210"
      : workerOrigin;
  const host = expected ? new URL(expected).host : local;
  const unavailable = () =>
    Response.json(
      { error: "Request unavailable" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  if (
    !allowConsole(h) ||
    (expected
      ? new URL(request.url).origin !== expected
      : h.get("host") !== host) ||
    (h.has("host") && h.get("host") !== host) ||
    (h.get("x-forwarded-host") ?? host) !== host ||
    h.has("origin") ||
    h.has("sec-fetch-site") ||
    h.get("content-type") !== "application/json" ||
    (h.has("content-length") &&
      (!/^\d{1,4}$/.test(h.get("content-length") || "") ||
        Number(h.get("content-length")) > 2048))
  )
    return unavailable();
  try {
    const body = await readBody(request);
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
