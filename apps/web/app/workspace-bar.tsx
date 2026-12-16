"use client";
import { useRef, useState } from "react";
import type { ConsoleContext, Member } from "@agent/registry/operators";
import { AgentMark } from "./agent-mark";
import { Users, LogOut, X, Layers2 } from "lucide-react";
import { changeTeam, signOut } from "./operator-actions";

export function WorkspaceBar({ context }: { context: ConsoleContext }) {
  const { actor, workspaceId, workspaces, members } = context;
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [exitError, setExitError] = useState(false);
  const [error, setError] = useState("");
  const [remove, setRemove] = useState<Member | null>(null);
  const [id, setId] = useState("");
  const [copied, setCopied] = useState(false);
  const owner = actor.role === "owner";
  async function change(
    action: "add" | "remove" | "switch" | "exit",
    target = "",
  ) {
    setBusy(true);
    setError("");
    try {
      if (action === "exit") await signOut();
      else {
        const result = await changeTeam(workspaceId, action, target);
        if (result.error) {
          setError(result.error);
          return;
        }
      }
      if (action !== "exit") window.location.replace("/console");
    } catch {
      if (action === "exit") setExitError(true);
      else setError("Refresh to check the current workspace and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <header>
      <div className="wrap topbar">
        <div className="brand">
          <a
            href="/"
            className="flex items-center gap-2"
            aria-label="Agent home"
          >
            <AgentMark />
            Agent
          </a>
          <span className="divide">/</span>
          <span className="project">
            <Layers2 size={15} />
            <span className="op-label">
              {owner
                ? "Personal workspace"
                : workspaces.find((w) => w.id === workspaceId)?.owner +
                  "’s workspace"}
            </span>
          </span>
        </div>
        <div className="op-controls">
          <button
            onClick={() => {
              setError("");
              setRemove(null);
              setCopied(false);
              dialog.current?.showModal();
            }}
          >
            <Users size={15} />
            Team
          </button>
          <button
            onClick={() => void change("exit")}
            disabled={busy}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
      <nav className="wrap">
        <a href="/console" aria-current="page">
          Agents
        </a>
        <a href="/integrate">Integration studio</a>
        <a href="/console/passkeys">Passkeys</a>
      </nav>
      {exitError && (
        <p role="alert" className="wrap">
          Could not sign out. Refresh to try again.
        </p>
      )}
      <dialog
        className="member-panel"
        ref={dialog}
        aria-labelledby="team-title"
      >
        <div className="member-title">
          <h2 id="team-title">Workspace access</h2>
          <button
            onClick={() => dialog.current?.close()}
            aria-label="Close team settings"
          >
            <X size={18} />
          </button>
        </div>
        <div className="member-body">
          <h3>Your operator ID</h3>
          <div className="member-id">
            <code>{actor.id}</code>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(actor.id);
                  setCopied(true);
                } catch {
                  setError("Select and copy your operator ID above.");
                }
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p>Share this ID with a workspace owner to join their team.</p>
          {workspaces.length > 1 && (
            <label>
              Active workspace
              <select
                disabled={busy}
                value={workspaceId}
                onChange={(e) => void change("switch", e.target.value)}
              >
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.owner} · {w.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <h3>Members · {members.length}</h3>
          <ul>
            {members.map((m) => (
              <li key={m.id}>
                <div>
                  <strong>
                    {m.name}
                    {m.id === actor.id ? " (you)" : ""}
                  </strong>
                  <small>
                    {m.role === "owner" ? "Owner" : "Editor"} ·{" "}
                    {m.id.slice(0, 8)}
                  </small>
                </div>
                {owner && m.role === "editor" && (
                  <button
                    type="button"
                    aria-label={"Remove " + m.name}
                    onClick={() => setRemove(m)}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
          {owner ? (
            remove ? (
              <div className="member-confirm">
                <p>
                  Remove {remove.name} and end their access to this workspace?
                </p>
                <button disabled={busy} onClick={() => setRemove(null)}>
                  Cancel
                </button>
                <button
                  disabled={busy}
                  className="remove-member"
                  onClick={() => void change("remove", remove.id)}
                >
                  Confirm removal
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void change("add", id.trim());
                }}
              >
                <label>
                  Operator ID
                  <input
                    required
                    value={id}
                    onChange={(e) => setId(e.target.value)}
                    autoComplete="off"
                    placeholder="Paste the full ID"
                  />
                </label>
                <p>
                  Editors can create, rename and suspend agents. Only the owner
                  can manage membership.
                </p>
                <button className="op-submit" disabled={busy}>
                  Add editor
                </button>
              </form>
            )
          ) : (
            <p>
              You can manage agents. Contact the owner to change team access.
            </p>
          )}
          {error && <div role="alert">{error}</div>}
        </div>
      </dialog>
    </header>
  );
}
