import RegistryView from "./registry-view";
import { listAgents } from "./registry.server";
export default async function AgentsPage() {
  const agents = await listAgents();
  return <RegistryView agents={agents} />;
}
