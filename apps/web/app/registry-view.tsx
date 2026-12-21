"use client";
import { BrowserConsent, useBrowserRequest } from "./browser-consent";
import { WorkspaceOverview } from "./workspace-overview";
import { RuntimePanel } from "./runtime-panel";
import { useRouter } from "next/navigation";
import { WorkspaceBar } from "./workspace-bar";
import type { ConsoleContext } from "@agent/registry/operators";
import { useState } from "react";
import type { Site } from "@agent/registry/sites";
import type { Agent } from "@agent/registry";
import {
  ArrowLeft,
  ArrowUpRight,
  Globe,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Pause,
  PenLine,
  Play,
  Plus,
  Search,
} from "lucide-react";
import { AgentDialog, type Edit } from "./agent-dialog";

function Avatar({ id }: { id: string }) {
  const bits = parseInt(id.slice(0, 6), 16);
  const cells = [];
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 5; x++) {
      if (bits & (1 << (3 * y + Math.min(x, 4 - x))))
        cells.push(
          <rect key={y * 5 + x} x={x} y={y} width="1" height="1" rx=".12" />,
        );
    }
  return (
    <svg aria-hidden className="avatar" viewBox="-1 -1 7 7" fill="currentColor">
      {cells}
    </svg>
  );
}

function EmptyArt() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 208 106"
      width="208"
      height="106"
      className="mx-auto"
    >
      <defs>
        <pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="4" r=".8" fill="#d1d1d8" />
        </pattern>
      </defs>
      <rect width="208" height="106" fill="url(#dots)" />
      {[-1, 1, 0].map((i) => (
        <g
          key={i}
          transform={
            "translate(" +
            (104 + i * 35) +
            " " +
            (51 + Math.abs(i) * 9) +
            ") rotate(" +
            i * 13 +
            ")"
          }
        >
          <rect
            x="-36"
            y="-39"
            width="72"
            height="83"
            rx="9"
            fill="#e9e9ef"
            stroke="#dadbe3"
          />
          <rect
            x="-36"
            y="-41"
            width="72"
            height="82"
            rx="9"
            fill="white"
            stroke="#d8d8df"
          />
          <rect x="-10" y="-34" width="20" height="4" rx="2" fill="#dbdce3" />
          <rect
            x="-15"
            y="-19"
            width="30"
            height="30"
            rx="8"
            fill={i ? "#eeeff4" : "#edebff"}
          />
          {i ? (
            <circle cy="-4" r="8" fill="#ced0dc" />
          ) : (
            <path
              d="M-9 -10h5v4h8v-4h5V3H5v-4H-5v4h-4zm5 14h8v3h-8Z"
              fill="#594bde"
            />
          )}
          <path
            d="M-17 21h34M-9 28H9"
            stroke={i ? "#e7e7ee" : "#c7c7d3"}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      ))}
    </svg>
  );
}

function AgentRow({
  agent,
  configure,
  pairing,
  edit,
}: {
  agent: Agent;
  configure?: (agent: Agent) => void;
  pairing: boolean;
  edit: (value: Edit) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(agent.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError(true);
    }
  }
  const runtimeLabel =
    pairing || agent.installations === 0
      ? "Pair runtime"
      : agent.installations +
        " " +
        (agent.installations === 1 ? "runtime" : "runtimes");
  const installButton =
    pairing && !agent.enabled ? (
      <span>Resume first</span>
    ) : configure ? (
      <button
        type="button"
        className="runtime-link"
        aria-label={runtimeLabel + " for " + agent.name}
        onClick={() => configure(agent)}
      >
        {runtimeLabel}
      </button>
    ) : null;
  return (
    <tr id={"agent-" + agent.id}>
      <td>
        <div className="flex gap-3 items-center">
          <Avatar id={agent.id} />
          <div className="min-w-0">
            <strong className="block break-words">{agent.name}</strong>
            <button
              className="identifier"
              title={agent.id}
              aria-label={
                "Copy ID for " +
                agent.name +
                " " +
                (copied
                  ? "Copied"
                  : agent.id.slice(0, 8) + "…" + agent.id.slice(-4))
              }
              onClick={copy}
            >
              {copied ? (
                <>
                  <Check size={13} /> Copied
                </>
              ) : (
                <>
                  {agent.id.slice(0, 8)}…{agent.id.slice(-4)}
                  <Copy size={12} />
                </>
              )}
            </button>
            <div className="mobile-runtime">{installButton}</div>
            {copyError && <code className="block break-all">{agent.id}</code>}
          </div>
        </div>
      </td>
      <td>
        <span className={"status " + (agent.enabled ? "on" : "off")}>
          <i />
          {agent.enabled ? "Active" : "Suspended"}
        </span>
      </td>
      <td className="keys">
        {installButton ??
          (agent.installations === 0 ? "None" : agent.installations)}
      </td>
      <td className="date">
        {new Date(agent.created).toISOString().slice(0, 10)}
      </td>
      <td>
        <div className="row-actions">
          <button
            aria-label={"Rename " + agent.name}
            title="Rename"
            onClick={() => edit({ action: "rename", agent })}
          >
            <PenLine />
          </button>
          <button
            aria-label={(agent.enabled ? "Suspend " : "Resume ") + agent.name}
            title={agent.enabled ? "Suspend" : "Resume"}
            onClick={() =>
              edit({ action: agent.enabled ? "suspend" : "resume", agent })
            }
          >
            {agent.enabled ? <Pause /> : <Play />}
          </button>
        </div>
      </td>
    </tr>
  );
}

export default function RegistryView({
  pilotCommand,
  target,
  unavailableVisit,
  agents,
  context,
}: {
  agents: Agent[];
  target?: Pick<Site, "id" | "name" | "sector"> & { visitor?: string };
  unavailableVisit?: boolean;
  pilotCommand?: string;
  context: ConsoleContext;
}) {
  const router = useRouter();
  const [runtime, setRuntime] = useState<Agent | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("");
  const request = useBrowserRequest(target);
  if (request && target)
    return (
      <BrowserConsent
        target={target}
        agents={agents}
        request={request}
        workspace={context.workspaceId}
      />
    );
  const visible = agents.filter(
    (a) =>
      (filter === "all" || a.enabled === (filter === "active")) &&
      (a.name + " " + a.id).toLowerCase().includes(query.trim().toLowerCase()),
  );
  function showAll() {
    setQuery("");
    setFilter("all");
  }
  function close(result?: string) {
    setEdit(null);
    if (result) {
      showAll();
      setMessage(result);
    }
  }
  return (
    <div className="registry">
      <WorkspaceBar context={context} />
      <main className="wrap">
        {target && (
          <div className="pair-context">
            <a
              href={
                target.visitor
                  ? "/console"
                  : "/websites?client=" + target.id + "#runtime-access"
              }
            >
              <ArrowLeft size={16} />{" "}
              {target.visitor ? "Cancel visit" : "Back to website"}
            </a>
            <div>
              <Globe size={16} />
              <strong>{target.name}</strong>
              <span>{target.sector}</span>
            </div>
          </div>
        )}
        <div className="heading">
          <div>
            <h1>{target ? "Choose an agent" : "Agents"}</h1>
            <p>
              {target
                ? target.visitor
                  ? "Review the verified host above. Pair one runtime to share a site-specific agent ID. The website decides membership."
                  : "Pair a runtime for this website only. You’ll review its fingerprint before approval."
                : "Manage the identities your agents use to sign in to websites."}
              {!target && context.actor.role === "owner" && (
                <>
                  {" "}
                  <a
                    className="font-medium text-zinc-900 underline underline-offset-4"
                    href="/console/activity"
                  >
                    View activity
                  </a>
                  {" · "}
                  <a
                    className="font-medium text-zinc-900 underline underline-offset-4"
                    href="/console/access"
                  >
                    Website access
                  </a>
                </>
              )}
            </p>
          </div>
          {agents.length > 0 && (
            <button
              className="primary"
              onClick={() => setEdit({ action: "create" })}
            >
              <Plus />
              New agent
            </button>
          )}
        </div>
        {!target && !unavailableVisit && (
          <WorkspaceOverview
            agents={agents}
            owner={context.actor.role === "owner"}
            pilot={!!pilotCommand}
          />
        )}
        <div role="status" className="sr-only">
          {message}
        </div>
        {!target && context.actor.role === "owner" && (
          <details
            open={unavailableVisit || undefined}
            className="mb-6 rounded-xl border border-zinc-200 bg-white px-5 py-4"
          >
            <summary className="cursor-pointer font-medium">
              Connect to another website
            </summary>
            <form action="/console" method="get" className="mt-4">
              <label htmlFor="visitor-host">Website hostname</label>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  autoCapitalize="none"
                  id="visitor-host"
                  type="text"
                  name="visit"
                  required
                  maxLength={151}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="app.example.org"
                  className="min-w-0 grow rounded-lg border border-zinc-300 px-3 py-2"
                />
                <button className="primary" type="submit">
                  Check website
                </button>
              </div>
              {unavailableVisit ? (
                <p className="mt-3 text-rose-800" role="alert">
                  Visitor sign-in is unavailable. Check the exact hostname. For
                  your own sites, open Websites.
                </p>
              ) : (
                <p className="mt-3 text-zinc-600">
                  Check the registry without contacting the website. Nothing is
                  shared until you approve a runtime and sign in.
                </p>
              )}
            </form>
          </details>
        )}
        {agents.length === 0 ? (
          <section className="empty-state">
            <EmptyArt />
            <h2>Create your first agent</h2>
            <p>
              {target?.visitor
                ? "Name your agent, then select Pair runtime to connect the browser it will use for this website."
                : "Your agent keeps the same identity across models and paired runtimes."}
            </p>
            <button
              className="primary"
              onClick={() => setEdit({ action: "create" })}
            >
              <Plus />
              Create agent
            </button>
          </section>
        ) : (
          <>
            <div className="tools">
              <label>
                <Search size={16} />
                <input
                  type="search"
                  aria-label="Search agents"
                  placeholder="Search by name or ID"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <div className="filter">
                <select
                  value={filter}
                  aria-label="Filter by status"
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="paused">Suspended</option>
                </select>
                <ChevronDown size={14} />
              </div>
            </div>
            <div className="records">
              <table aria-label="Registered agents">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Status</th>
                    <th className="keys">
                      {target ? "Website access" : "Installations"}
                    </th>
                    <th className="date">Created (UTC)</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((a) => (
                    <AgentRow
                      pairing={!!target}
                      configure={
                        context.actor.role === "owner" ? setRuntime : undefined
                      }
                      agent={a}
                      key={a.id}
                      edit={setEdit}
                    />
                  ))}
                </tbody>
              </table>
              {visible.length === 0 && (
                <div className="no-result">
                  <h2>No matching agents</h2>
                  <button className="secondary" onClick={showAll}>
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          </>
        )}
        <a
          className="inline-block text-sm font-medium text-indigo-800 underline underline-offset-4"
          href="/console/security"
        >
          Account security
        </a>
        <p className="scope">
          Signed in as {context.actor.name} · {context.actor.role}.{" "}
          {pilotCommand ? "Beta workspace." : "Development workspace."}
        </p>
        {context.actor.role === "owner" && (
          <a href="/websites" className="studio-entry">
            <Code2 size={20} />
            <div>
              <strong>Websites</strong>
              <p>Register a website or manage its sign-in settings.</p>
            </div>
            <span className="ml-auto">
              Manage websites <ArrowUpRight size={15} />
            </span>
          </a>
        )}
        <a className="studio-entry" href="/integrate">
          <Code2 size={20} />
          <div>
            <strong>Adding sign-in to a website?</strong>
            <p>
              Configure the Continue with Agent button and preview the flow.
            </p>
          </div>
          <span className="ml-auto">
            Open studio <ArrowUpRight size={15} />
          </span>
        </a>
      </main>
      {runtime && (
        <RuntimePanel
          pilotCommand={pilotCommand}
          visitor={
            target?.visitor
              ? {
                  id: target.id,
                  name: target.name,
                  sector: target.sector,
                  version: target.visitor,
                }
              : undefined
          }
          targetId={target?.id}
          agent={runtime}
          workspace={context.workspaceId}
          close={() => {
            setRuntime(null);
            router.refresh();
          }}
        />
      )}
      {edit && (
        <AgentDialog
          workspace={context.workspaceId}
          edit={edit}
          close={close}
        />
      )}
    </div>
  );
}
