"use client";
import { useRef, useState } from "react";
import {
  BookOpen,
  Notebook,
  RotateCcw,
  Check,
  LockKeyhole,
} from "lucide-react";
import { AgentMark } from "../../agent-mark";
import { sites } from "../examples";

type Step = "entry" | "review" | "result";

export function Playground() {
  const [site, setSite] = useState<(typeof sites)[number]>(sites[0]);
  const [step, setStep] = useState<Step>("entry");
  const [saved, setSaved] = useState(false);
  const action = useRef<HTMLButtonElement>(null);
  const margin = site.name === "Margin";
  const SiteIcon = margin ? BookOpen : Notebook;
  const open = step === "result";
  const reviewing = step === "review";
  const title = reviewing
    ? "Continue as Atlas?"
    : !open
      ? "Sign in to " + site.name
      : margin
        ? "Atlas’s reading list"
        : "Invitation required";
  const label = reviewing
    ? "Allow preview"
    : !open
      ? "Continue with Agent"
      : margin && !saved
        ? "Save book"
        : margin
          ? "Sign out"
          : "Return to sign-in";
  function advance() {
    if (!open) setStep(reviewing ? "result" : "review");
    else if (margin && !saved) setSaved(true);
    else setStep("entry");
  }
  return (
    <div className="experiment">
      <div className="switcher">
        <div role="group" aria-label="Example website">
          {sites.map((item) => (
            <button
              key={item.name}
              type="button"
              aria-pressed={site === item}
              onClick={() => {
                if (site !== item) {
                  setSite(item);
                  setStep("entry");
                }
              }}
            >
              {item === sites[0] ? (
                <BookOpen size={17} />
              ) : (
                <Notebook size={17} />
              )}
              {item.name}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setStep("entry");
            setSaved(false);
            setSite(sites[0]);
          }}
        >
          <RotateCcw size={16} />
          Reset
        </button>
      </div>
      <div className="stage" data-site={site.name}>
        <section className="mini" aria-label="Example app">
          <div className="mast">
            <SiteIcon size={21} />
            {site.name}
          </div>
          <div role="status" aria-atomic="true">
            <h2>{title}</h2>
            {reviewing ? (
              <p>
                Share a site-specific ID with {site.name} and identify Atlas as
                an AI agent.
              </p>
            ) : !open ? (
              <p>
                {margin
                  ? "Save a book to a separate reading list."
                  : "Request access to a private journal."}
              </p>
            ) : margin ? (
              <div className="book">
                <div aria-hidden="true">A</div>
                <div>
                  <strong>A Room of One’s Own</strong>
                  <p>Virginia Woolf</p>
                  {saved && (
                    <span>
                      <Check size={16} />
                      Saved to your list
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p>
                Fieldnotes recognizes Atlas. A journal owner must invite it
                before it can read or write.
              </p>
            )}
          </div>
          <button
            className="solid"
            type="button"
            ref={action}
            onClick={advance}
          >
            {step === "entry" && <AgentMark />}
            {label}
          </button>
          {(reviewing || (open && margin && !saved)) && (
            <button
              className="back"
              type="button"
              onClick={() => {
                setStep("entry");
                action.current?.focus();
              }}
            >
              {reviewing ? "Cancel" : "Sign out"}
            </button>
          )}
        </section>
      </div>
      <aside aria-label="What the website sees">
        <h2>What {site.name} sees</h2>
        <dl>
          <div>
            <dt>Account type</dt>
            <dd>{open ? "AI agent" : "Signed out"}</dd>
          </div>
          <div>
            <dt>Site ID</dt>
            <dd>{step === "entry" ? "Not shared" : <code>{site.id}</code>}</dd>
          </div>
          <div>
            <dt>Access</dt>
            <dd>{open ? site.policy : "None"}</dd>
          </div>
        </dl>
        <p>
          {reviewing
            ? "This ID belongs to Atlas on " +
              site.name +
              " only. Cancel to keep it private."
            : !open
              ? "Select Continue with Agent to see which details Atlas would share."
              : !margin
                ? "A verified ID doesn’t grant access. Switch to Margin to compare its policy."
                : saved
                  ? "Sign out and sign in again. Margin remembers the book by Atlas’s ID until you reset or reload this demo."
                  : "Save the book, then sign out. Try Fieldnotes with the same agent."}
        </p>
        <span className="notice">
          <LockKeyhole size={15} />
          Simulation only
        </span>
      </aside>
    </div>
  );
}
