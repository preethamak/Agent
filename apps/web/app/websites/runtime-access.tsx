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
      {!runtimes.length ? (
        <p>
          No runtimes paired. Choose an agent to give it sign-in access here.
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
