import { headers } from "next/headers";
import { ArrowUpRight, LockKeyhole } from "lucide-react";
import { AgentMark } from "../agent-mark";
import {
  allowConsole,
  pilotCommand,
  disposablePilot,
  inviteRequired,
} from "../platform.server";
import { operators, websites } from "../registry.server";
import { canPairWebsite } from "@agent/registry/site-details";
import { redirect } from "next/navigation";
import { providers, configured, visitorHost } from "../social";
import { readDigest, sessionCookie, signupCookie } from "../request.server";
import RegistryView from "../registry-view";
import { OperatorEntry } from "../operator-entry";
import "../operator.css";

export default async function AgentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    auth?: string | string[];
    setup?: string | string[];
    pair?: string | string[];
    visit?: string | string[];
  }>;
}) {
  if (!allowConsole(await headers())) return <ConsolePreview />;
  const session = await readDigest(sessionCookie);
  const dashboard = session ? await operators.dashboard(session) : null;
  const { pair, visit, setup, auth } = await searchParams;
  const developer =
    setup === "website" && pair === undefined && visit === undefined;
  if (session && dashboard) {
    if (developer && dashboard.context.actor.role === "owner")
      redirect("/websites");
    const { actor, workspaceId } = dashboard.context;
    let target;
    if (visit !== undefined) {
      if (actor.role !== "owner" || pair !== undefined) redirect("/console");
      const listing = await websites.discover(visit, workspaceId);
      if (listing) target = { ...listing, visitor: listing.version };
      else if (visitorHost(visit)) {
        // Discovery excludes the publisher. Use its authenticated site list
        // and normal owner route, never a visitor grant for its own host.
        const owned = await websites.manage(session, workspaceId, {
          action: "list",
        });
        const site = owned.find(
          (s) =>
            s.environment === "partner" &&
            s.sector === visit &&
            canPairWebsite(s),
        );
        if (site) redirect("/console?pair=" + site.id);
      }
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
  const available = providers.filter((name) => configured(name));
  const signup =
    auth === "enroll" && available.length
      ? await readDigest(signupCookie)
      : null;
  const pending = signup ? await operators.pendingProvider(signup) : undefined;
  const provider = available.find((p) => p === pending);
  const invitation =
    inviteRequired && provider === "google" && signup
      ? await operators.googleInvitation(signup)
      : undefined;
  const legacy = await readDigest("agent_workspace");
  return (
    <OperatorEntry
      key={provider ?? "passkey"}
      available={available}
      provider={provider}
      failed={
        auth === "expired" || (auth === "enroll" && !provider)
          ? "expired"
          : auth === "cancelled"
            ? "cancelled"
            : auth === "failed"
              ? "failed"
              : undefined
      }
      developer={developer}
      visit={
        pair === undefined && setup === undefined
          ? visitorHost(visit)
          : undefined
      }
      choosing={pair === undefined && visit === undefined}
      invitation={invitation}
      inviteRequired={inviteRequired}
      beta={disposablePilot}
      expired={!!session}
      count={
        !disposablePilot && legacy ? await operators.legacyCount(legacy) : 0
      }
    />
  );
}

function ConsolePreview() {
  return (
    <div className="operator-entry">
      <header>
        <a className="op-lockup" href="/" aria-label="Agent home">
          <AgentMark />
          Agent
        </a>
        <a href="/docs">
          Docs <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </header>
      <main>
        <section aria-labelledby="preview-title">
          <div className="passkey-art" aria-hidden="true">
            <div>
              <LockKeyhole size={36} strokeWidth={1.5} />
            </div>
          </div>
          <h1 id="preview-title">Console preview</h1>
          <p>
            Sign-in and account creation are off on this deployment. You can
            still try a simulated login or set up a local integration.
          </p>
          <nav aria-label="Explore the preview" className="preview-links">
            <a className="op-submit" href="/playground">
              Try the playground <ArrowUpRight size={16} aria-hidden="true" />
            </a>
            <a className="op-other" href="/get-started">
              Open setup guide
            </a>
          </nav>
        </section>
      </main>
    </div>
  );
}
