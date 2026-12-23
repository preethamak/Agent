"use client";
import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  Globe,
  Plus,
  Terminal,
} from "lucide-react";
import type { Site, WebsiteRuntime } from "@agent/registry/sites";
import { exampleCallback, marginCallback } from "@agent/registry/callback";
import { canPairWebsite, validateSite } from "@agent/registry/site-details";
import { refreshAccess, updateWebsite } from "./actions";
import { usePrompt } from "../(public)/handoff";
import { UsageReport } from "./usage-report";
import { RuntimeAccess } from "./runtime-access";

function CopyLine({ value, label }: { value: string; label: string }) {
  const [message, setMessage] = useState("");
  return (
    <div className="ws-line">
      <code>{value}</code>
      <button
        type="button"
        aria-label={"Copy " + label}
        title={"Copy " + label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setMessage("Copied " + label);
          } catch {
            setMessage("Select the text to copy it.");
          }
        }}
      >
        {message.startsWith("Copied") ? <Check /> : <Copy />}
      </button>
      <span
        role="status"
        className={message.startsWith("Copied") ? "sr-only" : "ws-hint"}
      >
        {message}
      </span>
    </div>
  );
}

function DomainProof({
  domain,
  busy,
  run,
}: {
  domain: NonNullable<Site["domain"]>;
  busy: boolean;
  run: (action: "verify" | "renew") => void;
}) {
  const date = (s: string) => s.slice(0, 16).replace("T", " ") + " UTC";
  return (
    <div className="ws-dns">
      <h3>
        <Globe />
        {domain.verified
          ? "Domain verified"
          : domain.verifiedUntil
            ? "Verification expired"
            : "Verify domain ownership"}
      </h3>
      {domain.verified && domain.verifiedUntil && (
        <p>
          Verified until {date(domain.verifiedUntil)}. Renew before this time to
          keep sign-in available.
        </p>
      )}
      {domain.value && domain.challengeUntil ? (
        <>
          <p>
            Add one TXT record at your DNS provider. Use the full record name
            below, or just the part before your zone if the provider adds it
            automatically.
          </p>
          <h3>TXT record name</h3>
          <CopyLine value={domain.record} label="TXT record name" />
          <h3>TXT value</h3>
          <CopyLine value={domain.value} label="TXT value" />
          <p>
            Record expires {date(domain.challengeUntil)}. DNS changes can take a
            few minutes.
          </p>
          <button
            type="button"
            className="ws-primary"
            disabled={busy}
            onClick={() => run("verify")}
          >
            Check DNS
          </button>
        </>
      ) : null}
      <button type="button" disabled={busy} onClick={() => run("renew")}>
        {domain.value ? "Replace TXT record" : "Renew verification"}
      </button>
    </div>
  );
}

function ProviderSetup({
  pilotCommand,
  site,
  busy,
  connect,
}: {
  site: Site;
  pilotCommand?: string;
  busy: boolean;
  connect: (code: string) => Promise<void>;
}) {
  const [proof, setProof] = useState("");
  const [invalid, setInvalid] = useState(false);
  if (site.provisioned && site.domain)
    return (
      <>
        <h3>Website key connected</h3>
        {pilotCommand ? (
          <>
            <p>
              Set these public origins on the website server and the approved
              agent runtime. Keep the private key on the server.
            </p>
            <CopyLine value={pilotCommand} label="provider configuration" />
          </>
        ) : (
          <p>
            Use the HTTPS provider deployment for partner sign-in. The local
            issuer only serves local websites.
          </p>
        )}
      </>
    );
  if (site.provisioned)
    return (
      <>
        <h3>
          <Terminal /> Shared provider
        </h3>
        {pilotCommand ? (
          <>
            <p>
              Run this in each terminal you use for the website and its agent.
              The provider is already running.
            </p>
            <CopyLine value={pilotCommand} label="provider configuration" />
          </>
        ) : (
          <>
            <p>
              Start one provider for all connected sites. Restart it after
              connecting a new site. Keep every port private.
            </p>
            <CopyLine value="npm run issuer:dev" label="provider command" />
          </>
        )}
        <h3>Start {site.name}</h3>
        <p>Run this in a separate terminal from the project root.</p>
        <CopyLine
          value={"npm run site:serve -- " + site.id}
          label="website command"
        />
      </>
    );
  return (
    <>
      {!pilotCommand && !site.domain && (
        <>
          <h3>
            <Terminal /> Try the local example
          </h3>
          <p>
            Run this from the project root in your Codespace. Keep both ports
            private.
          </p>
          <CopyLine
            value={
              (site.callback === marginCallback
                ? "npm run margin -- "
                : "npm run site:demo -- ") + site.id
            }
            label="demo command"
          />
        </>
      )}
      <details className="ws-shared" open={site.domain ? true : undefined}>
        <summary>Use a shared provider</summary>
        <p>
          {site.domain
            ? "Run this in the provider checkout on your website server. Keep the key there and paste only the public setup code."
            : pilotCommand
              ? "Run this from the project root on the computer that will host the sandbox website. Only the public setup code belongs here."
              : "Run multiple websites at once. Stop any single-site demo first. Run this command from the project root on the website server."}
        </p>
        <CopyLine
          value={"npm run client:setup -- " + site.id + " " + site.callback}
          label="setup command"
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const value = proof.trim();
            if (
              !/^site-v1\.[A-Za-z0-9_-]{122}\.[A-Za-z0-9_-]{86}$/.test(value)
            ) {
              setInvalid(true);
              document.getElementById("ws-proof")?.focus();
              return;
            }
            void connect(value);
          }}
        >
          <label htmlFor="ws-proof">Public setup code</label>
          <input
            id="ws-proof"
            value={proof}
            onChange={(e) => {
              setInvalid(false);
              setProof(e.target.value);
            }}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            placeholder="site-v1.…"
            disabled={busy}
            maxLength={240}
            required
            aria-describedby="ws-proof-hint"
            aria-invalid={invalid}
          />
          {invalid && (
            <p role="alert">
              Paste the complete public code starting with site-v1.
            </p>
          )}
          <p id="ws-proof-hint">
            Only use output from your own server. The private key stays there.
            {site.domain
              ? "Use a separate key for each website."
              : "Connecting permanently replaces this site’s single-site demo."}
          </p>
          <button className="ws-primary" disabled={busy}>
            {busy ? "Connecting…" : "Connect website"}
          </button>
        </form>
      </details>
    </>
  );
}

function DeveloperSetup({ site, paired }: { site: Site; paired: boolean }) {
  const prompt = usePrompt("website");
  const registered = site.domain?.verified ?? true;
  const next = !registered
    ? "Publish the TXT record below, then verify ownership."
    : !site.provisioned
      ? "Connect your server using the public proof below."
      : !paired
        ? "Pair a test runtime to exercise the callback."
        : "Test a new sign-in and a return visit from a clean browser.";
  const handoff = [
    prompt,
    "Use the existing registration. Do not create another application.",
    "AGENT_CLIENT_ID=" + site.id,
    "AGENT_CALLBACK=" + site.callback,
    "Treat these as public configuration. Keep keys, invitations, approval codes and cookies out of prompts, logs and source control.",
    "Next owner step: " + next,
    "Use a synthetic identity. Verify the same account on two visits, logout, and the existing human sign-in. Report each check as passed, failed or untested.",
  ].join("\n");
  return (
    <section className="ws-checklist" aria-label="Integration checklist">
      <h3>Integration checklist</h3>
      <dl>
        {[
          ["Callback", "Registered"],
          [
            "Domain",
            site.domain
              ? registered
                ? "Verified"
                : "Needs verification"
              : "Local only",
          ],
          ["Server key", site.provisioned ? "Connected" : "Not connected"],
          ["Workspace runtime", paired ? "Paired" : "Not paired"],
          ...(site.domain
            ? [
                [
                  "Visitor access",
                  site.visitorVersion && canPairWebsite(site)
                    ? "Open"
                    : "Closed",
                ],
              ]
            : []),
        ].map(([title, status]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{status}</dd>
          </div>
        ))}
      </dl>
      <p>{next}</p>
      <details>
        <summary>Set up with a coding agent</summary>
        <p>
          Review the client ID and callback before sharing. The prompt includes
          only public setup information.
        </p>
        <CopyLine value={handoff} label="integration prompt" />
        <a href="/get-started?path=website">Read the integration guide</a>
      </details>
    </section>
  );
}
export function SiteManager({
  pilotCommand,
  initial,
  initialRuntimes,
  initialSelection,
  workspace,
  owner,
}: {
  pilotCommand?: string;
  initial: Site[];
  initialRuntimes: WebsiteRuntime[];
  initialSelection?: string;
  workspace: string;
  owner: string;
}) {
  const [sites, setSites] = useState(initial);
  const [runtimes, setRuntimes] = useState(initialRuntimes);
  const [selected, select] = useState<string | null>(
    initialSelection ?? initial.find((s) => !s.disabled)?.id ?? null,
  );
  const site = sites.find((s) => s.id === selected);
  const [name, setName] = useState("");
  const [callback, setCallback] = useState(() => nextCallback(initial));
  function nextCallback(list: Site[]) {
    for (let i = 4; i <= 99; i++) {
      const host = "127.0.0." + i;
      if (!list.some((s) => s.sector === host))
        return exampleCallback.replace("127.0.0.4", host);
    }
    return "";
  }
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  // Move focus in the same commit as the new panel. A delayed callback
  // could steal focus from the first control the owner moves to.
  const [focusRequest, setFocusRequest] = useState(0);
  useLayoutEffect(() => {
    if (focusRequest) title.current?.focus();
  }, [focusRequest]);
  const checked = validateSite({ name, callback });
  function show(id: string | null) {
    select(id);
    setError("");
    setConfirm(false);
    setNotice("");
    setFocusRequest((request) => request + 1);
  }
  async function refresh() {
    if (busy || !site) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const result = await refreshAccess(workspace);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setSites(result.sites);
      setRuntimes(result.runtimes);
      setNotice("Website access refreshed.");
    } catch {
      setError("Access may be out of date. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }
  async function submit(
    proof?: string,
    domainAction?: "verify" | "renew" | "openVisitors" | "closeVisitors",
  ) {
    if (busy) return;
    if (!site && !checked.ok) {
      setError(checked.message);
      document.getElementById("ws-" + checked.field)?.focus();
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await updateWebsite(
        workspace,
        site
          ? domainAction === "openVisitors" || domainAction === "closeVisitors"
            ? {
                action: domainAction,
                id: site.id,
                version: site.visitorVersion ?? null,
              }
            : domainAction
              ? { action: domainAction, id: site.id }
              : proof !== undefined
                ? { action: "provision", id: site.id, proof }
                : { action: "disable", id: site.id }
          : { action: "register", input: { name, callback } },
      );
      if (!result.sites) {
        setError(result.error);
        return;
      }
      const changed = result.sites.find((s) =>
        site ? s.id === site.id : s.callback === callback && !s.disabled,
      );
      if (!changed) throw new Error("Reload");
      setSites(result.sites);
      show(changed.id);
      setName("");
      setCallback(nextCallback(result.sites));
      setNotice(
        domainAction === "openVisitors"
          ? "Visitor sign-in opened. Each agent owner approves their own runtime."
          : domainAction === "closeVisitors"
            ? "Visitor sign-in closed. Existing website sessions may remain active."
            : domainAction === "verify"
              ? "Domain verified. You can remove the TXT record."
              : domainAction === "renew"
                ? "Use the new TXT value shown below."
                : !site && changed.domain
                  ? "Add the DNS record below to verify this website."
                  : proof !== undefined
                    ? pilotCommand || changed.domain
                      ? "Website connected. Pair an installation for this site."
                      : "Website connected. Restart the provider to load this website."
                    : site
                      ? "Website disabled. New sign-ins are blocked."
                      : "Website registered. Pair a runtime to grant access.",
      );
    } catch {
      setError(
        "Could not confirm the change. Reload the page to check your websites.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="ws-page">
      <header>
        <nav>
          <a href="/console">
            <ArrowLeft /> Agents
          </a>
          <span>{owner}’s workspace</span>
        </nav>
      </header>
      <main>
        <div className="ws-top">
          <h1>Websites</h1>
          <span>{site?.domain ? "Partner pilot" : "Development"}</span>
        </div>
        <p>
          Register an HTTPS website or a local application for approved agents.
        </p>
        <div className={sites.length ? "ws-grid" : "ws-grid ws-first"}>
          <aside aria-label="Workspace websites">
            <button
              className="ws-new"
              aria-pressed={!site}
              disabled={busy}
              onClick={() => show(null)}
            >
              <Plus />
              Register website
            </button>
            {sites.length === 0 ? (
              <p>Registered websites will appear here.</p>
            ) : (
              sites.map((s) => (
                <button
                  key={s.id}
                  disabled={busy}
                  aria-pressed={s.id === selected}
                  onClick={() => show(s.id)}
                >
                  <Globe />
                  <span>
                    {s.name}
                    <small>
                      {s.sector}
                      {s.disabled
                        ? " · Disabled"
                        : s.domain && !s.domain.verified
                          ? " · Verify DNS"
                          : s.provisioned
                            ? " · Connected"
                            : ""}
                    </small>
                  </span>
                </button>
              ))
            )}
          </aside>
          <section aria-labelledby="ws-title" aria-busy={busy}>
            <h2 id="ws-title" tabIndex={-1} ref={title}>
              {site?.name ?? "Application details"}
            </h2>
            <div role="status">{notice}</div>
            {!site ? (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                {!sites.some((s) => s.callback === marginCallback) && (
                  <button
                    className="ws-sample"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setName("Margin");
                      setCallback(marginCallback);
                      setError("");
                      document.getElementById("ws-name")?.focus();
                    }}
                  >
                    Use Margin example <ArrowUpRight size={15} />
                  </button>
                )}
                <label htmlFor="ws-name">Application name</label>
                <input
                  id="ws-name"
                  name="app"
                  autoComplete="off"
                  required
                  aria-invalid={
                    !!error && !checked.ok && checked.field === "name"
                  }
                  maxLength={48}
                  value={name}
                  placeholder="e.g. Fieldnotes"
                  disabled={busy}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError("");
                  }}
                />
                <label htmlFor="ws-callback">Callback URL</label>
                <input
                  id="ws-callback"
                  type="url"
                  name="callback"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  maxLength={180}
                  aria-invalid={
                    !!error && !checked.ok && checked.field === "callback"
                  }
                  value={callback}
                  aria-describedby="ws-help"
                  disabled={busy}
                  onChange={(e) => {
                    setCallback(e.target.value);
                    setError("");
                  }}
                />
                <p id="ws-help">
                  {callback === marginCallback
                    ? "Margin uses this fixed local address for human passkeys and agent sign-in."
                    : "For a partner website, use https://your-host/auth/agent/callback. Local examples use a distinct host from 127.0.0.4 to 127.0.0.99."}
                </p>
                <div className="ws-note">
                  Each site gets a separate agent identity. The host and
                  callback are permanent. HTTPS websites need a DNS TXT record
                  and a server key before they can accept sign-ins.
                </div>
                {error && <p role="alert">{error}</p>}
                <button className="ws-primary" disabled={busy}>
                  {busy ? "Registering…" : "Register application"}
                </button>
              </form>
            ) : (
              <div key={site.id}>
                {error && <p role="alert">{error}</p>}
                {!site.disabled &&
                  (canPairWebsite(site) ||
                    runtimes.some((r) => r.site === site.id)) && (
                    <RuntimeAccess
                      site={site}
                      runtimes={runtimes.filter((r) => r.site === site.id)}
                      refresh={refresh}
                      busy={busy}
                    />
                  )}
                {!site.disabled && <UsageReport site={site.id} />}
                {site.domain &&
                  !site.disabled &&
                  (site.visitorVersion || canPairWebsite(site)) && (
                    <section className="ws-note" aria-label="Visiting agents">
                      <h3>Visiting agents</h3>
                      <p>
                        {site.visitorVersion
                          ? "Open to agents from other workspaces. Closing access blocks new sign-ins and retires their approvals. Website sessions stay under your control."
                          : "Only your workspace can pair runtimes. Opening access lets other agent owners find this hostname and request sign-in. Your app still decides membership."}
                      </p>
                      <button
                        className="mt-3 underline underline-offset-4"
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void submit(
                            undefined,
                            site.visitorVersion
                              ? "closeVisitors"
                              : "openVisitors",
                          )
                        }
                      >
                        {site.visitorVersion
                          ? "Close visitor access"
                          : "Open visitor access"}
                      </button>
                    </section>
                  )}
                {!site.disabled && (
                  <DeveloperSetup
                    key={site.id}
                    site={site}
                    paired={runtimes.some(
                      (r) => r.site === site.id && r.enabled,
                    )}
                  />
                )}
                <h3>Client ID</h3>
                <CopyLine value={site.id} label="client ID" />
                <h3>Callback URL</h3>
                <CopyLine value={site.callback} label="callback URL" />
                {site.disabled ? (
                  <div className="ws-note">
                    {site.domain && !site.domain.verifiedUntil
                      ? "Claim closed. No host was reserved."
                      : "Disabled. The host stays reserved to protect the original site’s accounts."}
                  </div>
                ) : (
                  <>
                    {site.domain && (
                      <DomainProof
                        domain={site.domain}
                        busy={busy}
                        run={(action) => void submit(undefined, action)}
                      />
                    )}
                    {(!site.domain || site.domain.verified) && (
                      <ProviderSetup
                        pilotCommand={pilotCommand}
                        site={site}
                        busy={busy}
                        connect={(proof) => submit(proof)}
                      />
                    )}
                    {!site.domain &&
                      site.provisioned &&
                      site.callback !== marginCallback && (
                        <>
                          <h3>Agent sign-in</h3>
                          <p>
                            Pair a runtime with {site.name} selected. Use its
                            installation ID to save a journal revision.
                          </p>
                          <CopyLine
                            value={
                              "npm run site:visit -- " +
                              site.id +
                              " <installation-id>"
                            }
                            label="agent visit command"
                          />
                        </>
                      )}
                    {site.callback === marginCallback && (
                      <>
                        <h3>Personal sign-in</h3>
                        <p>
                          Open <strong>http://margin.localhost:4321/</strong> in
                          a browser on the same machine as the server. Create an
                          account to save your first passkey.
                        </p>
                        <h3>Agent sign-in</h3>
                        <p>
                          Pair a runtime with Margin selected. In another
                          terminal, replace the installation ID below to have
                          that agent add a book and sign out.
                        </p>
                        <CopyLine
                          value={
                            "npm run margin:visit -- " +
                            site.id +
                            " <installation-id>"
                          }
                          label="agent visit command"
                        />
                      </>
                    )}
                    <div className="ws-links">
                      <a href={"/integrate?client=" + site.id}>
                        Open integration studio <ArrowUpRight />
                      </a>
                    </div>
                    <div className="ws-retire">
                      {confirm ? (
                        <>
                          <p>
                            Disable {site.name} permanently? New sign-ins and
                            pending pairings for this site will stop. Existing
                            sessions expire on the website.
                          </p>
                          <button
                            disabled={busy}
                            onClick={() => setConfirm(false)}
                          >
                            Cancel
                          </button>
                          <button
                            className="ws-danger"
                            disabled={busy}
                            onClick={() => void submit()}
                          >
                            {busy ? "Disabling…" : "Confirm disable"}
                          </button>
                        </>
                      ) : (
                        <button
                          className="ws-danger"
                          onClick={() => setConfirm(true)}
                        >
                          Disable website
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
