"use server";
import { headers } from "next/headers";
import { RegistryError } from "@agent/registry";
import { mutate } from "./registry.server";
import { revalidatePath } from "next/cache";
export async function saveAgent(form: FormData) {
  const request = await headers();
  if (request.get("sec-fetch-site") !== "same-origin" || !request.get("origin"))
    return { error: "Open the workspace directly before saving." };
  try {
    const id = await mutate(form);
    revalidatePath("/");
    return { id };
  } catch (error) {
    return {
      error:
        error instanceof RegistryError
          ? error.message
          : "Could not save the agent. Refresh to check its status.",
    };
  }
}
