import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { allowConsole } from "../../../../platform.server";
import { configured, beginSocial, finishSocial } from "../../../../social";
import { operators } from "../../../../registry.server";
import {
  readDigest,
  sessionCookie,
  setCookie,
  token,
  digest,
  origin,
  signupCookie,
} from "../../../../request.server";
export const dynamic = "force-dynamic";
const flowCookie = sessionCookie + "_oauth";
function back(path: string) {
  const response = NextResponse.redirect(new URL(path, origin), 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string; step: string }> },
) {
  const { provider, step } = await params;
  const config = configured(provider);
  if (
    !config ||
    !allowConsole(request.headers) ||
    (step !== "start" && step !== "callback")
  )
    return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  if (
    await readDigest(sessionCookie).then(
      async (s) => s && (await operators.dashboard(s)),
    )
  )
    return back("/console");
  let website = false;
  const failure = (reason: "failed" | "expired" | "cancelled") =>
    back("/console?auth=" + reason + (website ? "&setup=website" : ""));
  try {
    if (step === "start") {
      if (request.headers.get("sec-fetch-site") !== "same-origin")
        return back("/console?auth=failed");
      const seed = token();
      website = query.get("setup") === "website";
      const url = await beginSocial(config, origin, seed, website);
      await setCookie(flowCookie, seed + (website ? "w" : "a"), 300);
      await setCookie(signupCookie, "", 0);
      const response = NextResponse.redirect(url, 303);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }
    const flow = (await cookies()).get(flowCookie)?.value;
    await setCookie(flowCookie, "", 0);
    if (!flow || !/^([a-f0-9]{64})[wa]$/.test(flow)) return failure("expired");
    website = flow.endsWith("w");
    if (query.get("error") === "access_denied") return failure("cancelled");
    const subject = await finishSocial(
      config,
      origin,
      flow.slice(0, -1),
      website,
      query,
    );
    const session = token(),
      signup = token();
    const result = await operators.external(
      config.name,
      subject,
      digest(session),
      digest(signup),
    );
    if (result === "signed_in") {
      await setCookie(sessionCookie, session, 12 * 3600);
      return back(website ? "/websites" : "/console");
    }
    await setCookie(signupCookie, signup, 300);
    return back("/console?auth=enroll" + (website ? "&setup=website" : ""));
  } catch {
    return failure("failed");
  }
}
