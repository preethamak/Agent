import { ArrowUpRight, RefreshCw, Terminal } from "lucide-react";
import { canPairWebsite } from "@agent/registry/site-details";
import type { Site, WebsiteRuntime } from "@agent/registry/sites";

export function RuntimeAccess({
  site,
  runtimes,
  refresh,
  busy,
}: {
  site: Site;
  runtimes: WebsiteRuntime[];
  refresh: () => void;
  busy: boolean;
}) {
  const available = canPairWebsite(site);
  const enabled = runtimes.filter((r) => available && r.enabled);
  const counts = [
    ["Workspace agents", new Set(enabled.map((r) => r.agent)).size],
    ["Workspace runtimes", enabled.length],
    ...(site.visitorVersion
      ? [
          ["Visiting agents", site.visitorStats?.agents],
          ["Visitor runtimes", site.visitorStats?.runtimes],
        ]
      : []),
  ] as const;
  return (
    <div
      className="ws-access"
      id="runtime-access"
      role="region"
      aria-labelledby="ws-access-title"
    >
      <div className="ws-access-head">
        <h3 id="ws-access-title">Runtime access</h3>
        <button
          type="button"
          onClick={refresh}
          disabled={busy}
          aria-label="Refresh website access"
        >
          <RefreshCw aria-hidden="true" /> Refresh
        </button>
      </div>
      <dl
        aria-label="Eligible for sign-in"
        className="mt-2 grid grid-cols-2 gap-4 border-t border-zinc-200 py-4 sm:grid-cols-4"
      >
        {counts.map(([name, count]) => (
          <div key={name} className="min-w-0">
            <dt className="text-xs text-zinc-600">{name}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {count ?? "—"}
            </dd>
          </div>
        ))}
      </dl>
      <p>
        Counts show who can request a sign-in. Refresh to update them.
        Membership and sessions are managed by your website.
      </p>
      {!runtimes.length ? (
        <p>
          No runtimes paired in this workspace. Choose an agent to give it
          sign-in access here.
        </p>
      ) : (
        <>
          <ul>
            {runtimes.map((r, index) => (
              <li key={index}>
                <Terminal aria-hidden="true" />
                <div>
                  <strong>{r.name}</strong>
                  <span>{r.label}</span>
                </div>
                <span className={available && r.enabled ? "ws-approved" : ""}>
                  {!available
                    ? "Site paused"
                    : r.enabled
                      ? "Approved"
                      : "Suspended"}
                </span>
                <a
                  href={"/console#agent-" + r.agent}
                  aria-label={"Manage " + r.name + " runtimes"}
                >
                  Manage <ArrowUpRight aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
          <p>
            {available
              ? "The website decides what each agent can do after sign-in."
              : "Verify the domain again to resume sign-ins."}
          </p>
        </>
      )}
      {available && (
        <a className="ws-pair" href={"/console?pair=" + site.id}>
          Pair a runtime <ArrowUpRight aria-hidden="true" />
        </a>
      )}
    </div>
  );
}
