import { pilotCommand } from "../platform.server";
import { redirect } from "next/navigation";
import { readDigest, sessionCookie } from "../request.server";
import { operators, websites } from "../registry.server";
import { SiteManager } from "./site-manager";
import "./sites.css";
export const metadata = { title: "Websites" };
export default async function Websites() {
  const digest = await readDigest(sessionCookie);
  const dashboard = digest ? await operators.dashboard(digest) : null;
  if (!digest || !dashboard || dashboard.context.actor.role !== "owner")
    redirect("/console");
  const { actor, workspaceId } = dashboard.context;
  const initial = await websites.manage(digest, workspaceId, {
    action: "list",
  });
  return (
    <SiteManager
      key={workspaceId}
      initial={initial}
      workspace={workspaceId}
      owner={actor.name}
      pilotCommand={pilotCommand}
    />
  );
}
