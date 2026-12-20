import "server-only";
import { workerOrigin, allowConsole } from "./platform.server";
import { cookies, headers } from "next/headers";
import { createHash, randomBytes } from "node:crypto";

const isTest = process.env.AGENT_TEST_DB === "1";
const codespace =
  !workerOrigin &&
  process.env.CODESPACES === "true" &&
  process.env.CODESPACE_NAME;
function operatorOrigin() {
  if (workerOrigin) {
    const url = new URL(workerOrigin);
    if (
      url.origin !== workerOrigin ||
      (url.protocol !== "https:" && workerOrigin !== "http://localhost:3210")
    )
      throw new Error("Invalid Worker origin");
    return url.origin;
  }
  if (isTest) return "http://localhost:3210";
  if (codespace)
    return (
      "https://" +
      codespace +
      "-3000." +
      (process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || "app.github.dev")
    );
  const url = new URL(process.env.OPERATOR_ORIGIN || "http://localhost:3000");
  if (url.protocol !== "https:" && url.origin !== "http://localhost:3000")
    throw new Error("Provide an HTTPS OPERATOR_ORIGIN");
  return url.origin;
}
export const origin = operatorOrigin();
export const rpID = new URL(origin).hostname;
const secure = origin.startsWith("https:");
export const sessionCookie = (secure ? "__Host-" : "") + "agent_operator";
export const challengeCookie = (secure ? "__Host-" : "") + "agent_challenge";
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const token = () => randomBytes(32).toString("hex");
export async function requestAllowed() {
  const h = await headers();
  if (!allowConsole(h)) return false;
  const value = h.get("origin");
  return (
    h.get("sec-fetch-site") === "same-origin" &&
    (value === origin ||
      (!!codespace &&
        (value === "http://localhost:3000" ||
          value === "https://localhost:3000")))
  );
}
export async function readDigest(key: string) {
  if (!allowConsole(await headers())) return null;
  const s = (await cookies()).get(key)?.value;
  return s && /^[a-f0-9]{64}$/.test(s) ? digest(s) : null;
}
export async function setCookie(key: string, value: string, maxAge: number) {
  (await cookies()).set(key, value, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export const signupCookie = sessionCookie + "_signup";
