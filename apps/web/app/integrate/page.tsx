import { redirect } from "next/navigation";
import { readDigest, sessionCookie } from "../request.server";
import { operators, websites } from "../registry.server";
import { pilotIssuer } from "../platform.server";
import Studio from "./studio";

export default async function IntegrationPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string }>;
}) {
  const { client } = await searchParams;
  const session = await readDigest(sessionCookie);
  const dashboard = session ? await operators.dashboard(session) : null;
  const owner = dashboard?.context.actor.role === "owner";
  if (!client) return <Studio owner={owner} />;
  if (!session || !dashboard || !owner) redirect("/console");
  const sites = await websites.manage(session, dashboard.context.workspaceId, {
    action: "list",
  });
  const selected = sites.find((site) => site.id === client && !site.disabled);
  if (!selected) redirect("/websites");
  return (
    <Studio
      owner
      issuer={pilotIssuer}
      registered={selected}
      key={selected.id}
    />
  );
}
