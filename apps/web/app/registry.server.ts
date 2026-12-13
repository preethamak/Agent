import "server-only";
import { Registry, RegistryError, type Change } from "@agent/registry";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { resolve } from "node:path";

// This preview uses a browser-scoped development workspace. Never use it as team auth.
const socket = resolve(process.cwd(), "../../.local/registry/socket");
const db = new Registry(
  socket,
  process.env.AGENT_TEST_DB === "1" ? "agent_test" : "agent_dev",
);
const cookieName = "agent_workspace";
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
async function current() {
  const jar = await cookies();
  const cookie = jar.get(cookieName)?.value;
  return cookie && /^[a-f0-9]{64}$/.test(cookie) ? cookie : null;
}
export async function listAgents() {
  const session = await current();
  return session ? db.list(digest(session)) : [];
}
function parse(form: FormData): Change {
  const action = form.get("action");
  const name = String(form.get("name") ?? "");
  if (action === "create") return { action, name };
  const id = String(form.get("id"));
  const version = Number(form.get("version"));
  if (
    (action !== "rename" && action !== "suspend" && action !== "resume") ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
    !Number.isSafeInteger(version) ||
    version < 1
  )
    throw new RegistryError("Refresh the list and try again.");
  return { action, id, version, name };
}
export async function mutate(form: FormData) {
  const change = parse(form);
  const session = await current();
  if (!session && change.action !== "create")
    throw new RegistryError("This workspace is unavailable. Refresh the page.");
  const value = session ?? randomBytes(32).toString("hex");
  const id = await db.change(digest(value), change);
  if (!session) {
    const jar = await cookies();
    jar.set(cookieName, value, {
      httpOnly: true,
      sameSite: "lax",
      secure:
        process.env.NODE_ENV === "production" &&
        process.env.AGENT_TEST_DB !== "1",
      maxAge: 30 * 86400,
      path: "/",
    });
  }
  return id;
}
