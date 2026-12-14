"use server";
import { requestAllowed } from "./request.server";
import { RegistryError } from "@agent/registry";
import { mutate } from "./registry.server";
import { revalidatePath } from "next/cache";
export async function saveAgent(form: FormData) {
  if (!(await requestAllowed()))
    return { error: "Open the workspace directly before saving." };
  try {
    const id = await mutate(form);
    revalidatePath("/console");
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
