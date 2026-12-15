"use client";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  Globe,
  Plus,
  Terminal,
} from "lucide-react";
import type { Site } from "@agent/registry/sites";
import { exampleCallback, marginCallback } from "@agent/registry/callback";
import { validateSite } from "@agent/registry/site-details";
import { updateWebsite } from "./actions";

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
      {!pilotCommand && (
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
      <details className="ws-shared">
        <summary>Use a shared provider</summary>
        <p>
          {pilotCommand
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
            Connecting permanently replaces this site’s single-site demo.
          </p>
          <button className="ws-primary" disabled={busy}>
            {busy ? "Connecting…" : "Connect website"}
          </button>
        </form>
      </details>
    </>
  );
}

export function SiteManager({
  pilotCommand,
  initial,
  workspace,
  owner,
}: {
  pilotCommand?: string;
  initial: Site[];
  workspace: string;
  owner: string;
}) {
  const [sites, setSites] = useState(initial);
  const [selected, select] = useState<string | null>(
    initial.find((s) => !s.disabled)?.id ?? null,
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
  const checked = validateSite({ name, callback });
  function show(id: string | null) {
    select(id);
    setError("");
    setConfirm(false);
    setNotice("");
    requestAnimationFrame(() => title.current?.focus());
  }
  async function submit(proof?: string) {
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
          ? proof !== undefined
            ? { action: "provision", id: site.id, proof }
            : { action: "disable", id: site.id }
          : { action: "register", input: { name, callback } },
      );
      if (!result.sites) {
        setError(result.error);
        return;
      }
      const changed = result.sites.find((s) =>
        site ? s.id === site.id : s.callback === callback,
      );
      if (!changed) throw new Error("Reload");
      setSites(result.sites);
      show(changed.id);
      setName("");
      setCallback(nextCallback(result.sites));
      setNotice(
        proof !== undefined
          ? "Website connected. Restart the provider to load this website."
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
          <span>Development</span>
        </div>
        <p>
          Register a local application to accept sign-ins from approved agents.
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
                    : "Enter the exact return address. Use a separate host from 127.0.0.4 to 127.0.0.99 for each site."}
                </p>
                <div className="ws-note">
                  Each site gets a separate agent identity. The host and
                  callback are permanent. External domains aren’t available yet.
                </div>
                {error && <p role="alert">{error}</p>}
                <button className="ws-primary" disabled={busy}>
                  {busy ? "Registering…" : "Register application"}
                </button>
              </form>
            ) : (
              <div key={site.id}>
                <h3>Client ID</h3>
                <CopyLine value={site.id} label="client ID" />
                <h3>Callback URL</h3>
                <CopyLine value={site.callback} label="callback URL" />
                {site.disabled ? (
                  <div className="ws-note">
                    Disabled. The host stays reserved to protect the original
                    site’s accounts.
                  </div>
                ) : (
                  <>
                    <ProviderSetup
                      pilotCommand={pilotCommand}
                      site={site}
                      busy={busy}
                      connect={(proof) => submit(proof)}
                    />
                    {site.provisioned && site.callback !== marginCallback && (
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
                      <a href="/console">
                        Pair a runtime <ArrowUpRight />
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
                {error && <p role="alert">{error}</p>}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
