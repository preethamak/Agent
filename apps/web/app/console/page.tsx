import { pilotCommand } from "../platform.server";
import { operators, websites } from "../registry.server";
import { canPairWebsite } from "@agent/registry/site-details";
import { redirect } from "next/navigation";
import { readDigest, sessionCookie } from "../request.server";
import RegistryView from "../registry-view";
import { OperatorEntry } from "../operator-entry";
import "../operator.css";

export default async function AgentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    pair?: string | string[];
    visit?: string | string[];
  }>;
}) {
  const session = await readDigest(sessionCookie);
  const dashboard = session ? await operators.dashboard(session) : null;
  if (session && dashboard) {
    const { pair, visit } = await searchParams;
    const { actor, workspaceId } = dashboard.context;
    let target;
    if (visit !== undefined) {
      if (actor.role !== "owner" || pair !== undefined) redirect("/console");
      const listing = await websites.discover(visit, workspaceId);
      if (listing) target = { ...listing, visitor: listing.version };
    } else if (pair !== undefined) {
      if (actor.role !== "owner") redirect("/console");
      const sites = await websites.manage(session, workspaceId, {
        action: "list",
      });
      const site = sites.find((s) => s.id === pair && canPairWebsite(s));
      if (!site) redirect("/websites");
      target = { id: site.id, name: site.name, sector: site.sector };
    }
    return (
      <RegistryView
        pilotCommand={pilotCommand}
        key={workspaceId + (target?.id ?? "")}
        unavailableVisit={visit !== undefined && !target}
        target={target}
        {...dashboard}
      />
    );
  }
  const legacy = await readDigest("agent_workspace");
  return (
    <OperatorEntry
      expired={!!session}
      count={legacy ? await operators.legacyCount(legacy) : 0}
    />
  );
}
