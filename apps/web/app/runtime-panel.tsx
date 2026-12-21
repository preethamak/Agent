"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, RefreshCw, Terminal, X } from "lucide-react";
import { canPairWebsite } from "@agent/registry/site-details";
import type { Agent } from "@agent/registry";
import type { Command, Installation, Panel } from "@agent/registry/enrollment";
import { manageRuntime } from "./runtime-actions";
import "./runtime.css";

function CopyValue({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState("");
  return (
    <div className="rt-code">
      <code aria-label={label}>{text}</code>
      <button
        title={"Copy " + label}
        aria-label={"Copy " + label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setStatus("Copied");
          } catch {
            setStatus("Select the text to copy");
          }
        }}
      >
        {status === "Copied" ? <Check /> : <Copy />}
      </button>
      <span role="status" className="sr-only">
        {status}
      </span>
    </div>
  );
}

export function RuntimePanel({
  pilotCommand,
  targetId,
  visitor,
  agent,
  workspace,
  close,
}: {
  pilotCommand?: string;
  targetId?: string;
  visitor?: { id: string; name: string; sector: string; version: string };
  agent: Agent;
  workspace: string;
  close: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [approved, setApproved] = useState(false);
  const [remove, setRemove] = useState<Installation | null>(null);
  const [matched, setMatched] = useState(false);
  const run = useCallback(
    async (command: Command, success = "") => {
      setBusy(true);
      setError("");
      setMessage("");
      try {
        const next = await manageRuntime(workspace, agent.id, command);
        if (!next.panel) {
          setError(next.error || "Refresh and try again.");
          return;
        }
        setPanel(next.panel);
        setApproved(command.action === "approve");
        setRemove(null);
        setMatched(false);
        setMessage(success);
      } catch {
        setError("Could not load this workspace. Refresh and try again.");
      } finally {
        setBusy(false);
      }
    },
    [agent.id, workspace],
  );
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    void run({ action: "list" });
    return () => dialog.close();
  }, [run]);
  const describeSites = (ids: string[]) =>
    ids
      .map((id) => {
        const site = panel?.sites.find((s) => s.id === id);
        return site
          ? site.name +
              " (" +
              site.sector +
              ")" +
              (site.disabled ? " · disabled" : "")
          : id;
      })
      .join(" · ");
  const pending = panel?.pending;
  const target = visitor
    ? { ...visitor, environment: "partner" }
    : targetId &&
      panel?.sites.find((site) => site.id === targetId && canPairWebsite(site));
  const visit = (id: string) =>
    panel?.visits.find((v) => v.installation === id);
  const pendingVisit = pending && visit(pending.installation);
  // A pending rotation or a request from another workflow keeps its original scope.
  const otherRequest =
    targetId &&
    pending &&
    (pending.replaces ||
      pending.sites.length !== 1 ||
      pending.sites[0] !== targetId);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    if (!pending) return;
    const t = setTimeout(
      () => setExpired(true),
      Math.max(0, Date.parse(pending.expires) - Date.now()),
    );
    return () => clearTimeout(t);
  }, [pending]);
  const refresh = () => void run({ action: "list" });
  return createPortal(
    <dialog
      className="rt-panel"
      ref={modal}
      aria-labelledby="rt-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <Terminal size={18} />
        <h2 id="rt-title">Runtime access</h2>
        <button aria-label="Close runtime settings" onClick={close}>
          <X />
        </button>
      </header>
      <div className="rt-body" aria-busy={busy}>
        <div className="rt-agent">
          <strong>{agent.name}</strong>
          <span>
            {target && target.environment === "partner"
              ? "Partner pilot"
              : "Development"}
          </span>
        </div>
        {error && (
          <div role="alert">
            {error} <button onClick={refresh}>Refresh</button>
          </div>
        )}
        <div role="status">{busy ? "Updating…" : message}</div>
        {panel && (
          <>
            {!targetId && panel.active.length > 0 && (
              <section>
                <h3>Paired runtimes</h3>
                {panel.active.map((item) => (
                  <article key={item.id}>
                    <strong>{item.label}</strong>
                    <p>
                      {visit(item.id)?.host ?? describeSites(item.sites)} ·{" "}
                      {visit(item.id)?.available === false
                        ? "Visitor access closed"
                        : panel.enabled
                          ? "Active"
                          : "Suspended"}
                    </p>
                    <code>{item.fingerprint}</code>
                    {remove?.id === item.id ? (
                      <div className="rt-confirm">
                        <p>
                          Stop new sign-ins from this runtime? Existing website
                          sessions can remain active.
                        </p>
                        <div className="rt-actions">
                          <button
                            disabled={busy}
                            onClick={() => setRemove(null)}
                          >
                            Keep access
                          </button>
                          <button
                            className="rt-danger"
                            disabled={busy}
                            onClick={() =>
                              void run(
                                { action: "revoke", id: item.id },
                                "Runtime revoked.",
                              )
                            }
                          >
                            Confirm revocation
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rt-actions">
                        {panel.enabled &&
                          !pending &&
                          visit(item.id)?.available !== false &&
                          item.sites.some(
                            (id) =>
                              !panel.sites.some(
                                (s) => s.id === id && s.disabled,
                              ),
                          ) && (
                            <button
                              disabled={busy}
                              aria-label={"Rotate key for " + item.label}
                              onClick={() =>
                                void run({ action: "rotate", id: item.id })
                              }
                            >
                              Rotate key
                            </button>
                          )}
                        <button
                          disabled={busy}
                          aria-label={"Revoke " + item.label}
                          onClick={() => setRemove(item)}
                        >
                          Revoke
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </section>
            )}
            {targetId && !target ? (
              <p role="alert">
                This website is no longer available for pairing.{" "}
                <a className="underline" href="/websites">
                  Check website settings
                </a>
              </p>
            ) : target && approved ? (
              <section>
                <h3>
                  {agent.name} can now sign in to {target.name}
                </h3>
                <p>
                  {target.sector} controls which accounts and data the agent can
                  access.
                </p>
                {visitor && (
                  <p>
                    Ask the paired agent to start a fresh visit in its own
                    browser. Try “Go to {target.sector} and sign in with
                    Continue with Agent.”
                  </p>
                )}
                <a
                  className="rt-return"
                  href={
                    visitor
                      ? "/console"
                      : "/websites?client=" + target.id + "#runtime-access"
                  }
                >
                  {visitor ? "Manage runtimes" : "View website access"}
                </a>
              </section>
            ) : otherRequest ? (
              <section>
                <h3>Another request is open</h3>
                <p>
                  Finish or cancel it in{" "}
                  <a className="underline" href={"/console#agent-" + agent.id}>
                    runtime settings
                  </a>{" "}
                  before pairing for this website.
                </p>
              </section>
            ) : !panel.enabled ? (
              <p>Resume this agent before pairing a runtime.</p>
            ) : pending ? (
              <section>
                <h3>
                  {pending.replaces ? "Replace key" : "Pair runtime"} ·{" "}
                  {pending.label}
                </h3>
                <p>
                  Allowed sites ·{" "}
                  {pendingVisit?.host ?? describeSites(pending.sites)}
                </p>
                {pendingVisit && (
                  <p>
                    {pendingVisit.available
                      ? "This external website receives a separate agent ID. It controls membership. Your personal account stays separate."
                      : "Visitor access is closed. Cancel this request and check the website again."}
                  </p>
                )}
                {pending.replaces && (
                  <p>
                    The existing key stays active until you approve its
                    replacement.
                  </p>
                )}
                {expired ? (
                  <div role="alert">
                    Request expired.{" "}
                    <button onClick={refresh}>Start again</button>
                  </div>
                ) : (
                  <>
                    <p>
                      Expires at{" "}
                      {new Date(pending.expires).toISOString().slice(11, 19)}{" "}
                      UTC
                    </p>
                    {pending.fingerprint ? (
                      <div>
                        <h4>Verify the fingerprint</h4>
                        <p>
                          Compare all eight groups with the output from your
                          runtime.
                        </p>
                        <code
                          className="rt-print"
                          data-testid="key-fingerprint"
                        >
                          {pending.fingerprint}
                        </code>
                        <label>
                          <input
                            type="checkbox"
                            checked={matched}
                            onChange={(e) => setMatched(e.target.checked)}
                          />
                          The fingerprints match
                        </label>
                      </div>
                    ) : (
                      <>
                        <h4>
                          1. Run in the{" "}
                          {pilotCommand
                            ? "agent's terminal"
                            : "Codespace terminal"}
                        </h4>
                        {pilotCommand && (
                          <CopyValue
                            text={pilotCommand}
                            label="provider configuration"
                          />
                        )}
                        <CopyValue
                          text="npm run runtime:pair"
                          label="pairing command"
                        />
                        {(pendingVisit?.available ||
                          pending.sites.every((id) =>
                            panel?.sites.some((site) => site.id === id),
                          )) && (
                          <details className="rt-python">
                            <summary>Pair Python over MCP</summary>
                            <p>
                              Use this command instead of the Node command
                              above. For a first installation, run{" "}
                              <code>npm run python:setup</code> before pairing.
                            </p>
                            <CopyValue
                              text="npm run python:pair"
                              label="Python pairing command"
                            />
                          </details>
                        )}
                        <h4>2. Paste this request ID when prompted</h4>
                        <CopyValue text={pending.id} label="request ID" />
                        <p>
                          Return here to check the fingerprint before granting
                          access.
                        </p>
                      </>
                    )}
                    <div className="rt-actions">
                      <button
                        disabled={busy}
                        onClick={() =>
                          void run(
                            { action: "cancel", id: pending.id },
                            "Request cancelled.",
                          )
                        }
                      >
                        Cancel request
                      </button>
                      {pending.fingerprint ? (
                        <button
                          className="rt-primary"
                          disabled={
                            busy ||
                            !matched ||
                            pendingVisit?.available === false
                          }
                          onClick={() =>
                            void run(
                              {
                                action: "approve",
                                id: pending.id,
                                fingerprint: pending.fingerprint!,
                              },
                              pending.replaces
                                ? "Key rotated."
                                : "Runtime paired.",
                            )
                          }
                        >
                          {pending.replaces
                            ? "Approve rotation"
                            : "Approve runtime"}
                        </button>
                      ) : (
                        <button
                          className="rt-primary"
                          disabled={busy}
                          onClick={refresh}
                        >
                          <RefreshCw />
                          Check for proof
                        </button>
                      )}
                    </div>
                  </>
                )}
              </section>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  void run(
                    visitor
                      ? {
                          action: "visit",
                          label: String(data.get("label")),
                          id: visitor.id,
                          version: visitor.version,
                        }
                      : {
                          action: "add",
                          label: String(data.get("label")),
                          sites: target
                            ? [target.id]
                            : data.getAll("site").map(String),
                        },
                  );
                }}
              >
                <h3>Pair a runtime</h3>
                {target ? (
                  <div className="rt-scope">
                    <strong>{target.name}</strong>
                    <span>{target.sector}</span>
                    <p>This installation will be limited to this website.</p>
                    {visitor && (
                      <p>
                        Check the exact host. Approve only a fingerprint from
                        your own device.{" "}
                        <a
                          className="underline"
                          href="/get-started?path=runtime"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Prepare your connector before requesting a code
                        </a>
                        .
                      </p>
                    )}
                  </div>
                ) : (
                  <p>Choose which websites this installation can sign in to.</p>
                )}
                <label className="rt-text">
                  Runtime name
                  <input
                    type="text"
                    name="label"
                    required
                    maxLength={48}
                    placeholder="e.g. My laptop"
                  />
                </label>
                {!target && (
                  <fieldset>
                    <legend>Allowed sites</legend>
                    <label>
                      <input type="checkbox" name="site" value="board" />
                      Board
                    </label>
                    <label>
                      <input type="checkbox" name="site" value="notes" />
                      Notes
                    </label>
                    {panel.sites.filter(canPairWebsite).map((site) => (
                      <label key={site.id}>
                        <input type="checkbox" name="site" value={site.id} />
                        <span className="min-w-0 wrap-anywhere">
                          {site.name} · {site.sector}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
                <div className="rt-actions">
                  <button className="rt-primary" disabled={busy}>
                    Create pairing request
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
