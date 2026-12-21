"use client";
import { AgentMark } from "./agent-mark";
import { useState, useSyncExternalStore } from "react";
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

// The server can render the form before its click and WebAuthn handlers are attached.
const subscribe = () => () => {};
const ready = () => true;
const pending = () => false;

export function OperatorEntry({
  provider,
  available,
  failed,
  developer,
  choosing,
  visit,
  count,
  expired,
  invitation,
  beta = false,
  inviteRequired = false,
}: {
  provider?: string;
  available: string[];
  failed?: "expired" | "cancelled" | "failed";
  developer: boolean;
  choosing: boolean;
  visit?: string;
  count: number;
  expired: boolean;
  invitation?: { reference: string; invited: boolean };
  beta?: boolean;
  inviteRequired?: boolean;
}) {
  const interactive = useSyncExternalStore(subscribe, ready, pending);
  const [create, setCreate] = useState(!!provider);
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
          provider,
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
          {choosing && (
            <nav className="op-path" aria-label="After sign-in">
              <a href="/console" aria-current={!developer ? "page" : undefined}>
                Manage agents
              </a>
              <a
                href="/console?setup=website"
                aria-current={developer ? "page" : undefined}
              >
                Add to website
              </a>
            </nav>
          )}
          <p>
            {developer
              ? "Sign in as the website owner to register a callback and verify your domain."
              : create
                ? "Your passkey opens the console. Each agent gets its own identity."
                : "Use your passkey to manage your agents and workspace members."}
          </p>
          {visit && (
            <p className="op-note">
              After sign-in, review access to <strong>{visit}</strong>. Signing
              in grants no permissions.
            </p>
          )}
          {beta && !inviteRequired && !create && !provider && (
            <button
              type="button"
              className="op-social w-full"
              onClick={() => mode(true)}
              disabled={busy || !interactive}
            >
              Create a free account
            </button>
          )}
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
          {failed && (
            <div role="alert" className="op-note">
              {failed === "expired"
                ? "This sign-in expired or the browser lost the request. Start again in this browser and finish within five minutes."
                : failed === "cancelled"
                  ? "Sign-in cancelled. You can try again or use your passkey."
                  : "Provider sign-in could not be completed. Try again or use your passkey."}
            </div>
          )}
          {!create &&
            (choosing || visit) &&
            available.map((name) => (
              <a
                className="op-social"
                key={name}
                href={
                  "/console/auth/" +
                  name +
                  "/start" +
                  (visit
                    ? "?visit=" + encodeURIComponent(visit)
                    : developer
                      ? "?setup=website"
                      : "")
                }
              >
                Continue with {name === "google" ? "Google" : "GitHub"}
              </a>
            ))}
          {provider && create && (
            <p className="op-note">
              Create a new account with{" "}
              {provider === "google" ? "Google" : "GitHub"} and a backup
              passkey. Finish within five minutes. To return to an existing
              passkey account, go back to sign in.
            </p>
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
                  disabled={busy || !interactive}
                />
                {inviteRequired && (
                  <>
                    {invitation?.invited ? (
                      <div className="op-note" role="status">
                        Single-use invitation confirmed for this Google account.
                        Create a passkey to finish.
                      </div>
                    ) : (
                      <>
                        {invitation && (
                          <small>
                            Share this reference with the beta administrator for
                            approval, then refresh this page.{" "}
                            <code style={{ overflowWrap: "anywhere" }}>
                              {invitation.reference}
                            </code>
                          </small>
                        )}
                        <label htmlFor="op-invite">
                          Private beta invitation
                        </label>
                        <input
                          id="op-invite"
                          name="invite"
                          type="password"
                          autoComplete="off"
                          minLength={64}
                          maxLength={64}
                          required
                          disabled={busy || !interactive}
                        />
                      </>
                    )}
                  </>
                )}
                {beta && (
                  <small>
                    Beta accounts and agent identities are temporary. They will
                    not transfer to the permanent service.
                  </small>
                )}
                {count > 0 && !beta && !provider && (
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
            <button className="op-submit" disabled={busy || !interactive}>
              <KeyRound size={17} />
              {busy
                ? "Waiting for your device…"
                : create
                  ? "Create passkey"
                  : "Sign in with passkey"}
            </button>
          </form>
          {!create && (
            <details className="op-help">
              <summary>Can’t use your passkey?</summary>
              <p>
                Choose another device in the passkey prompt or use a backup
                passkey. A new account won’t restore access to your agents.
              </p>
            </details>
          )}
          {(create || !beta || inviteRequired || provider) && (
            <button
              disabled={busy || !interactive}
              className="op-other"
              onClick={() =>
                provider
                  ? window.location.assign(
                      visit
                        ? "/console?visit=" + encodeURIComponent(visit)
                        : developer
                          ? "/console?setup=website"
                          : "/console",
                    )
                  : mode(!create)
              }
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
          )}
        </section>
      </main>
      <footer>
        <span>
          {beta
            ? inviteRequired
              ? "Private beta"
              : "Open beta"
            : "Operator console"}
        </span>
        <a href="/get-started">Setup guide</a>
      </footer>
    </div>
  );
}
