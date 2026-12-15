import { startIssuer } from "./issuer-dev.mjs";
import { parsePlan, prepareKms, regionalClient } from "../apps/issuer/kms.mjs";

export async function startManagedIssuer(
  source,
  now = Date.now,
  createClient = regionalClient,
) {
  const plan = parsePlan(source, now());
  const client = createClient(plan.region);
  const close = () => client.destroy();
  try {
    const snapshot = await prepareKms(plan, client, now);
    return await startIssuer(now, { snapshot, close });
  } catch (error) {
    close();
    throw error;
  }
}

if (import.meta.main) {
  try {
    if (process.env.AGENT_TEST_DB === "1")
      throw new Error("Use the offline test launcher");
    await startManagedIssuer(process.env.AGENT_KMS_PLAN);
  } catch {
    console.error(
      "Managed issuer unavailable. Check the signing plan, workload permissions and local setup.",
    );
    process.exitCode = 1;
  }
}
