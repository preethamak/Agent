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

// Verify possession and approve exactly the key just proven. The registry
// rechecks workspace ownership, pending request and site access under lock.
export async function proveBrowser(
  workspace: string,
  agent: string,
  id: string,
  pem: string,
  proof: string,
) {
  const session = await readDigest(sessionCookie);
  if (!session || !(await requestAllowed())) return false;
  try {
    const { pending } = await enrollment.manage(session, workspace, agent, {
      action: "list",
    });
    if (
      !pending ||
      pending.id !== id ||
      pending.replaces ||
      pending.sites.length !== 1 ||
      pending.label !== "Browser sign-in"
    )
      return false;
    const { fingerprint } = await enrollment.prove(id, pem, proof);
    const panel = await enrollment.manage(session, workspace, agent, {
      action: "approve",
      id,
      fingerprint,
    });
    return panel.active.some(
      (i) => i.id === pending.installation && i.fingerprint === fingerprint,
    );
  } catch {
    return false;
  }
}
