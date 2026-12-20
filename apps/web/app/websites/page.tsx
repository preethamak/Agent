import { pilotCommand } from "../platform.server";
import { redirect } from "next/navigation";
import { readDigest, sessionCookie } from "../request.server";
import { operators, websites } from "../registry.server";
import { SiteManager } from "./site-manager";
import "./sites.css";
export const metadata = { title: "Websites" };
export default async function Websites({
  searchParams,
}: {
  searchParams: Promise<{ client?: string | string[] }>;
}) {
  const digest = await readDigest(sessionCookie);
  const dashboard = digest ? await operators.dashboard(digest) : null;
  if (!digest || !dashboard) redirect("/console?setup=website");
  if (dashboard.context.actor.role !== "owner") redirect("/console");
  const { actor, workspaceId } = dashboard.context;
  const { client } = await searchParams;
  const { sites, runtimes } = await websites.overview(digest, workspaceId);
  const selected = sites.find((s) => s.id === client);
  if (client !== undefined && !selected) redirect("/websites");
  return (
    <SiteManager
      key={workspaceId + (selected?.id ?? "")}
      initial={sites}
      initialRuntimes={runtimes}
      initialSelection={selected?.id}
      workspace={workspaceId}
      owner={actor.name}
      pilotCommand={pilotCommand}
    />
  );
}
