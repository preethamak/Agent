"use server";
import { RegistryError } from "@agent/registry";
import { websites } from "../registry.server";
import { readDigest, sessionCookie, requestAllowed } from "../request.server";
export async function updateWebsite(
  workspace: string,
  command:
    | { action: "register"; input: { name: string; callback: string } }
    | { action: "disable"; id: string },
) {
  const session = await readDigest(sessionCookie);
  if (!session || !(await requestAllowed()))
    return { error: "Sign in again to manage websites." };
  try {
    return { sites: await websites.manage(session, workspace, command) };
  } catch (e) {
    return {
      error:
        e instanceof RegistryError
          ? e.message
          : "Could not confirm the change. Reload the page and check your websites.",
    };
  }
}
