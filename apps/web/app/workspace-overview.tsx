"use client";

import type { Agent } from "@agent/registry";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { HostSetup, SkillSetup } from "./(public)/docs/host-setup";
import styles from "./workspace-overview.module.css";

export function WorkspaceOverview({
  agents,
  owner,
  pilot,
}: {
  agents: Agent[];
  owner: boolean;
  pilot: boolean;
}) {
  const [panel, select] = useState("");
  const active = agents.filter((agent) => agent.enabled);
  const metrics = [
    ["Enabled agents", active.length],
    [
      "Paired runtimes",
      agents.reduce((count, agent) => count + agent.installations, 0),
    ],
    ["Awaiting setup", active.filter((agent) => !agent.installations).length],
    ["Suspended", agents.length - active.length],
  ] as const;
  return (
    <section aria-label="Workspace overview" className={styles.overview}>
      <div className={styles.menu}>
        {owner && (
          <a href="/websites">
            Websites <ArrowUpRight size={14} />
          </a>
        )}
        <a href="/console/security">Security</a>
        {["MCP", "Skills", "Usage and billing"].map((item) => (
          <button
            key={item}
            type="button"
            aria-expanded={panel === item}
            aria-controls="workspace-tool"
            onClick={() => select(panel === item ? "" : item)}
          >
            {item}
          </button>
        ))}
      </div>
      <dl>
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div hidden={!panel} id="workspace-tool" className={styles.panel}>
        {panel === "MCP" && (
          <>
            <h2>Connect a local MCP host</h2>
            <p>
              Open an agent’s runtime settings and pair Python with the sites it
              needs. After approval, generate the Codex configuration in the
              same checkout as the connector.
            </p>
            <HostSetup />
            <p>
              <a href="/docs#python">Pair Python</a> ·{" "}
              <a href="/docs#codex">Configure Codex</a>
              {owner && (
                <>
                  {" "}
                  · <a href="/console/access">Review runtime permissions</a>
                </>
              )}
            </p>
          </>
        )}
        {panel === "Skills" && (
          <>
            <h2>Install a project skill</h2>
            <p>
              Run the selected command from your project root. Adjust the path
              to your Agent checkout. Skills provide instructions and grant no
              account access.
            </p>
            <SkillSetup />
            <a href="/docs#sdk">SDK and skill guide</a>
          </>
        )}
        {panel === "Usage and billing" && (
          <>
            <h2>{pilot ? "Private beta" : "Development workspace"} · Free</h2>
            <p>
              This workspace has {agents.length} registered{" "}
              {agents.length === 1 ? "agent" : "agents"}. Paired runtimes
              include unrevoked installations on suspended agents. Awaiting
              setup counts enabled agents without an installation.
            </p>
            <p>
              There is no payment method or metered billing in this release.
            </p>
            {owner && <a href="/console/activity">Review workspace events</a>}
          </>
        )}
      </div>
    </section>
  );
}
