import { pilotCommand } from "../platform.server";
import { operators } from "../registry.server";
import { readDigest, sessionCookie } from "../request.server";
import RegistryView from "../registry-view";
import { OperatorEntry } from "../operator-entry";
import "../operator.css";

export default async function AgentsPage() {
  const session = await readDigest(sessionCookie);
  const dashboard = session ? await operators.dashboard(session) : null;
  if (dashboard)
    return (
      <RegistryView
        pilotCommand={pilotCommand}
        key={dashboard.context.workspaceId}
        {...dashboard}
      />
    );
  const legacy = await readDigest("agent_workspace");
  return (
    <OperatorEntry
      expired={!!session}
      count={legacy ? await operators.legacyCount(legacy) : 0}
    />
  );
}
