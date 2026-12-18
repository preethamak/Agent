"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Fingerprint, KeyRound, Plus } from "lucide-react";
import {
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
} from "@simplewebauthn/browser";
import type { PasskeySummary } from "@agent/registry/passkeys";
import { startChange, verifyChange, saveBackup, cancelSetup } from "./actions";

type Step =
  | { kind: "name" }
  | {
      kind: "save";
      label: string;
      options: PublicKeyCredentialCreationOptionsJSON;
    }
  | { kind: "remove"; key: PasskeySummary };
const primary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700";
const secondary =
  "min-h-11 px-2 font-medium text-zinc-700 hover:underline underline-offset-4";

export function PasskeySettings({
  keys,
  name,
  operator,
}: {
  keys: PasskeySummary[];
  name: string;
  operator: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [refreshing, transition] = useTransition();
  const busy = working || refreshing;
  const dialog = useRef<HTMLDialogElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  function open(next: Step) {
    setError("");
    setMessage("");
    setStep(next);
    dialog.current?.showModal();
  }
  function close() {
    dialog.current?.close();
    setStep(null);
    setError("");
  }
  async function cancel() {
    if (busy) return;
    if (step?.kind === "save") {
      setWorking(true);
      try {
        await cancelSetup(step.options.challenge);
      } catch {
        setMessage("No passkey added. The request will expire automatically.");
      } finally {
        setWorking(false);
      }
    }
    close();
  }
  function complete(message: string) {
    close();
    setMessage(message);
    transition(() => router.refresh());
    addButton.current?.focus();
  }
  async function submit(form: FormData) {
    if (!step || busy) return;
    setError("");
    setWorking(true);
    try {
      if (!window.PublicKeyCredential) {
        setError("Open this page in a browser with passkey support.");
        return;
      }
      if (step.kind === "save") {
        const response = await startRegistration({ optionsJSON: step.options });
        const result = await saveBackup(step.options.challenge, response);
        if ("error" in result) {
          setStep({ kind: "name" });
          setError(result.error);
          return;
        }
        complete(
          "Backup passkey added. You can use it the next time you sign in.",
        );
        return;
      }
      const label = String(form.get("label") ?? "").trim();
      const start = await startChange(
        operator,
        step.kind === "remove"
          ? { action: "remove", handle: step.key.handle }
          : { action: "add", label },
      );
      if ("error" in start) {
        setError(start.error);
        return;
      }
      const proof = await startAuthentication({ optionsJSON: start.options });
      const result = await verifyChange(start.options.challenge, proof);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      if ("removed" in result) {
        complete("Passkey removed. Other console sessions have ended.");
      } else {
        setStep({ kind: "save", label, options: result.options });
        title.current?.focus();
      }
    } catch (e) {
      if (e instanceof Error && e.name === "InvalidStateError") {
        setError(
          "A passkey is already saved here. Choose a different device or security key.",
        );
      } else if (
        e instanceof Error &&
        (e.name === "NotAllowedError" || e.name === "AbortError")
      ) {
        setError(
          "The request was cancelled or timed out. Try again when ready.",
        );
      } else {
        setError(
          "Couldn’t confirm this change. Close and refresh to check your passkeys.",
        );
      }
    } finally {
      setWorking(false);
    }
  }
  return (
    <div className="min-h-dvh bg-[#fafafa] text-sm text-zinc-900 antialiased [&_button]:cursor-pointer [&_button:disabled]:cursor-wait [&_button:disabled]:opacity-60 [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-4 [&_:focus-visible]:outline-violet-700">
      <header className="border-b border-zinc-200 bg-white">
        <nav className="mx-auto flex min-h-16 max-w-4xl items-center justify-between gap-6 px-5 sm:px-8">
          <a
            href="/console"
            className="inline-flex shrink-0 items-center gap-2 font-medium hover:underline"
          >
            <ArrowLeft size={16} />
            Agents
          </a>
          <span className="truncate text-zinc-600">{name}</span>
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-16">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <h1 className="text-[2rem] font-semibold tracking-[-.045em]">
              Passkeys
            </h1>
            <p className="mt-2 max-w-md text-[15px] leading-6 text-zinc-600">
              These keys sign you in to the console across all your workspaces.
              Your agents use separate credentials.
            </p>
          </div>
          <button
            ref={addButton}
            disabled={busy}
            className={primary}
            onClick={() => open({ kind: "name" })}
          >
            <Plus size={16} />
            Add passkey
          </button>
        </div>
        <p
          role="status"
          className="mt-5 flex items-start gap-2 text-emerald-800 empty:hidden"
        >
          {message && (
            <>
              <Check size={18} />
              {message}
            </>
          )}
        </p>
        <section
          className="mt-9 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[0_1px_3px_#18181b05]"
          aria-labelledby="saved-keys"
          aria-busy={busy}
        >
          <h2
            id="saved-keys"
            className="border-b border-zinc-200 bg-zinc-50 px-5 py-3 font-medium"
          >
            Saved passkeys{" "}
            <span className="ml-1 text-zinc-600">({keys.length})</span>
          </h2>
          <ul className="divide-y divide-zinc-200">
            {keys.map((k) => (
              <li key={k.handle} className="flex items-center gap-3.5 p-5">
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#f1effc] text-[#5142b5]">
                  <KeyRound size={19} strokeWidth={1.7} />
                </div>
                <div className="min-w-0 flex-1">
                  <strong className="block wrap-anywhere text-[15px] font-medium">
                    {k.label}
                  </strong>
                  <span className="mt-0.5 block text-[13px] text-zinc-600">
                    Added <time dateTime={k.created}>{k.created}</time> UTC
                  </span>
                </div>
                {keys.length > 1 && (
                  <button
                    className="min-h-11 font-medium text-red-800 underline-offset-4 hover:underline"
                    disabled={busy}
                    aria-label={"Remove " + k.label}
                    onClick={() => open({ kind: "remove", key: k })}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
        <aside className="mt-7 flex items-start gap-3 text-zinc-700">
          <Fingerprint className="mt-0.5 shrink-0 text-zinc-500" size={20} />
          <div>
            <h2 className="font-medium text-zinc-900">
              {keys.length === 1 ? "Keep a second way in" : "Lost a device?"}
            </h2>
            <p className="mt-1 max-w-xl leading-6">
              {keys.length === 1
                ? "Add a backup on a separate device or hardware security key. If you lose every passkey, you won’t be able to recover this account."
                : "Sign in with a remaining passkey and remove the missing one. This ends all other console sessions. Your agents and existing website sessions stay unchanged."}
            </p>
          </div>
        </aside>
      </main>
      <dialog
        ref={dialog}
        aria-labelledby="change-title"
        aria-describedby="change-note"
        onCancel={(e) => {
          e.preventDefault();
          void cancel();
        }}
        className="m-auto w-[min(430px,calc(100%-32px))] rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-900 shadow-xl backdrop:bg-zinc-950/35"
      >
        {step && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit(new FormData(e.currentTarget));
            }}
          >
            <h2
              tabIndex={-1}
              id="change-title"
              ref={title}
              className="wrap-anywhere text-xl font-semibold tracking-tight focus:outline-none"
            >
              {step.kind === "remove"
                ? "Remove " + step.key.label + "?"
                : step.kind === "name"
                  ? "Add a passkey"
                  : "Save " + step.label}
            </h2>
            <p id="change-note" className="mt-2 leading-6 text-zinc-600">
              {step.kind === "name"
                ? "First, verify one of your existing passkeys. Then choose where to save the new one."
                : step.kind === "save"
                  ? "Choose a different device or security key when prompted. Finish within three minutes."
                  : "Verify with a different passkey to remove this one and sign out every other console session. Your agent credentials stay active."}
            </p>
            {step.kind === "name" && (
              <label className="mt-6 block font-medium">
                Passkey name
                <input
                  autoFocus
                  disabled={busy}
                  required
                  name="label"
                  autoComplete="off"
                  maxLength={48}
                  className="mt-2 block w-full rounded-lg border border-zinc-400 p-3 text-base font-normal"
                  placeholder="e.g. Office security key"
                />
              </label>
            )}
            {error && (
              <p role="alert" className="mt-4 leading-5 text-red-800">
                {error}
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                disabled={busy}
                className={secondary}
                onClick={() => void cancel()}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className={
                  step.kind === "remove"
                    ? "min-h-11 rounded-lg bg-red-800 px-4 font-medium text-white hover:bg-red-900"
                    : primary
                }
              >
                {busy
                  ? "Waiting for your device…"
                  : step.kind === "name"
                    ? "Verify existing passkey"
                    : step.kind === "remove"
                      ? "Verify and remove"
                      : "Save backup passkey"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
