import { SiteStore } from "@agent/registry/sites";
import { EnrollmentStore } from "@agent/registry/enrollment";
import "server-only";
import { Registry, RegistryError, type Change } from "@agent/registry";
import { Operators } from "@agent/registry/operators";
import { resolve } from "node:path";
import { readDigest, sessionCookie } from "./request.server";
const socket = resolve(process.cwd(), "../../.local/registry/socket");
const db = new Registry(
  socket,
  process.env.AGENT_TEST_DB === "1" ? "agent_test" : "agent_dev",
);

export const operators = new Operators(db);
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
  const session = await readDigest(sessionCookie);
  if (!session)
    throw new RegistryError(
      "Workspace access changed. Refresh and sign in again.",
    );
  return operators.change(session, String(form.get("workspace")), parse(form));
}
export const enrollment = new EnrollmentStore(db);

export const websites = new SiteStore(db);
