"use server";
import type { SiteCommand } from "@agent/registry/sites";
import { RegistryError } from "@agent/registry";
import { websites } from "../registry.server";
import { readDigest, sessionCookie, requestAllowed } from "../request.server";
export async function refreshAccess(workspace: string) {
  const session = await readDigest(sessionCookie);
  if (!session || !(await requestAllowed()))
    return { error: "Sign in again to refresh website access." };
  try {
    return await websites.overview(session, workspace);
  } catch (e) {
    return {
      error:
        e instanceof RegistryError
          ? e.message
          : "Could not refresh access. Try again.",
    };
  }
}

export async function updateWebsite(workspace: string, command: SiteCommand) {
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
