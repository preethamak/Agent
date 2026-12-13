"use server";
import type { Command } from "@agent/registry/enrollment";
import { RegistryError } from "@agent/registry";
import { enrollment } from "./registry.server";
import { readDigest, sessionCookie, requestAllowed } from "./request.server";

export async function manageRuntime(
  workspace: string,
  agent: string,
  cmd: Command,
) {
  const session = await readDigest(sessionCookie);
  if (!session || !(await requestAllowed()))
    return { error: "Sign in again to manage installations." };
  try {
    return { panel: await enrollment.manage(session, workspace, agent, cmd) };
  } catch (e) {
    return {
      error:
        e instanceof RegistryError
          ? e.message
          : "Could not confirm this change. Refresh and try again.",
    };
  }
}
