"use client";
import { AgentMark } from "./agent-mark";
import { useState } from "react";
import {
  Fingerprint,
  KeyRound,
  ArrowUpRight,
  Code2,
  ChevronLeft,
} from "lucide-react";
import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import {
  registrationOptions,
  authenticationOptions,
  finish,
} from "./operator-actions";

export function OperatorEntry({
  count,
  expired,
  inviteRequired = false,
}: {
  count: number;
  expired: boolean;
  inviteRequired?: boolean;
}) {
  const [create, setCreate] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function mode(value: boolean) {
    setCreate(value);
    setMessage("");
  }
  async function run(form: FormData) {
    if (busy) return;
    if (!window.PublicKeyCredential) {
      setMessage("Open this page in a browser that supports passkeys.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      let response;
      if (create) {
        const result = await registrationOptions(
          String(form.get("name")),
          form.has("transfer"),
          inviteRequired ? String(form.get("invite") ?? "") : undefined,
        );
        if (!result.options) {
          setMessage(result.error);
          return;
        }
        response = await startRegistration({ optionsJSON: result.options });
      } else {
        response = await startAuthentication({
          optionsJSON: await authenticationOptions(),
        });
      }
      const checked = await finish(response);
      if (checked.error) {
        setMessage(checked.error);
        return;
      }
      // Next renders the authenticated page when the action sets the session cookie.
    } catch (e) {
      setMessage(
        e instanceof Error && e.name === "NotAllowedError"
          ? "Passkey request cancelled or timed out. You can try again."
          : "Couldn’t finish the passkey request. Open this page directly and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="operator-entry">
      <header>
        <a className="op-lockup" href="/" aria-label="Agent home">
          <AgentMark />
          Agent
        </a>
        <a href="/integrate">
          <Code2 size={16} />
          Integration studio
          <ArrowUpRight size={14} />
        </a>
      </header>
      <main>
        <section aria-labelledby="op-title">
          <div className="passkey-art" aria-hidden="true">
            <div>
              <Fingerprint size={38} strokeWidth={1.45} />
              <span>
                <KeyRound size={15} />
              </span>
            </div>
          </div>
          <h1 id="op-title">
            {create ? "Create operator account" : "Sign in to Agent"}
          </h1>
          <p>
            {create
              ? "Your passkey opens the console. Each agent gets its own identity."
              : "Use your passkey to manage your agents and workspace members."}
          </p>
          {expired && !create && (
            <div className="op-note" role="status">
              Your session ended or workspace access changed. Sign in to return
              to your own workspace.
            </div>
          )}
          {count > 0 && !create && (
            <div className="op-note">
              This browser has {count} development{" "}
              {count === 1 ? "agent" : "agents"}. Create an operator account to
              keep {count === 1 ? "it" : "them"}.
            </div>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void run(new FormData(event.currentTarget));
            }}
          >
            {create && (
              <>
                <label htmlFor="op-name">Display name</label>
                <input
                  id="op-name"
                  name="name"
                  autoComplete="nickname"
                  placeholder="Your name"
                  maxLength={48}
                  required
                  autoFocus
                  disabled={busy}
                />
                {inviteRequired && (
                  <>
                    <label htmlFor="op-invite">Private beta invitation</label>
                    <input
                      id="op-invite"
                      name="invite"
                      type="password"
                      autoComplete="off"
                      minLength={64}
                      maxLength={64}
                      required
                      disabled={busy}
                    />
                    <small>
                      Beta identities are disposable and will not transfer to
                      the permanent service.
                    </small>
                  </>
                )}
                {count > 0 && !inviteRequired && (
                  <label className="transfer">
                    <input name="transfer" type="checkbox" defaultChecked />
                    Move {count} existing {count === 1 ? "agent" : "agents"} to
                    this workspace
                  </label>
                )}
                <small>
                  Save this passkey somewhere you trust. Once signed in, add a
                  backup under Passkeys in case you lose this device.
                </small>
              </>
            )}
            {message && <div role="alert">{message}</div>}
            <button className="op-submit" disabled={busy}>
              <KeyRound size={17} />
              {busy
                ? "Waiting for your device…"
                : create
                  ? "Create passkey"
                  : "Sign in with passkey"}
            </button>
          </form>
          <button
            disabled={busy}
            className="op-other"
            onClick={() => mode(!create)}
          >
            {create ? (
              <>
                <ChevronLeft size={15} />
                Back to sign in
              </>
            ) : (
              "Create operator account"
            )}
          </button>
        </section>
      </main>
      <footer>
        <span>Development console</span>
        <span>Operator access</span>
      </footer>
    </div>
  );
}
