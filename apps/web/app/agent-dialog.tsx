"use client";
import { useEffect, useRef, useState } from "react";
import type { Agent } from "@agent/registry";
import { X } from "lucide-react";
import { saveAgent } from "./actions";
export type Edit =
  | { action: "create" }
  | { action: "rename" | "suspend" | "resume"; agent: Agent };
const labels = {
  create: "Create agent",
  rename: "Rename agent",
  suspend: "Suspend agent",
  resume: "Resume agent",
};
export function AgentDialog({
  workspace,
  edit,
  close,
}: {
  workspace: string;
  edit: Edit;
  close: (result?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const agent = edit.action === "create" ? null : edit.agent;
  const naming = edit.action === "create" || edit.action === "rename";
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
    return () => el.close();
  }, []);
  async function submit(data: FormData) {
    setBusy(true);
    try {
      data.set("workspace", workspace);
      const result = await saveAgent(data);
      if (result.error) {
        setError(result.error);
        return;
      }
      dialog.current?.close();
      close(labels[edit.action] + " completed");
    } catch {
      setError("Unable to confirm the change. Refresh before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      aria-labelledby="dialog-title"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void submit(new FormData(e.currentTarget));
        }}
      >
        <div className="flex items-center justify-between">
          <h2 id="dialog-title">{labels[edit.action]}</h2>
          <button
            type="button"
            aria-label="Close dialog"
            disabled={busy}
            onClick={() => close()}
          >
            <X size={18} />
          </button>
        </div>
        <input type="hidden" name="action" value={edit.action} />
        {agent && (
          <>
            <input type="hidden" name="id" value={agent.id} />
            <input type="hidden" name="version" value={agent.version} />
          </>
        )}
        {naming ? (
          <>
            <label htmlFor="agent-name">Agent name</label>
            <input
              id="agent-name"
              name="name"
              required
              maxLength={64}
              placeholder="e.g. Research assistant"
              autoComplete="off"
              defaultValue={agent?.name}
              aria-describedby="name-help"
            />
            <p id="name-help">
              {agent
                ? "The permanent ID stays the same."
                : "Choose a unique name for this workspace. You can change it later."}
            </p>
          </>
        ) : (
          <p>
            <strong className="break-all">{agent?.name}</strong>
            {edit.action === "suspend"
              ? " will be blocked from new sign-ins. Existing website sessions may stay active."
              : " will be available for new sign-ins. Revoked keys stay disabled."}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="buttons">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => close()}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={"primary " + (edit.action === "suspend" ? "danger" : "")}
            disabled={busy}
          >
            {busy ? "Saving…" : labels[edit.action]}
          </button>
        </div>
      </form>
    </dialog>
  );
}
