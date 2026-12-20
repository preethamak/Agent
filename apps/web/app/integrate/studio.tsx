"use client";
import type { Site } from "@agent/registry/sites";
import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Code2,
  Copy,
  Fingerprint,
  KeyRound,
  Layers,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";

import { AgentMark, markPath } from "../agent-mark";

function setupStatus(site?: Site, issuer?: string) {
  if (!site)
    return "Design your button, try the sign-in flow and copy the HTML or React component for your app.";
  if (!site.domain)
    return "Preview the button with your registered development settings.";
  if (!site.domain.verified)
    return site.domain.verifiedUntil
      ? "Sign-in is paused. Renew domain verification in Manage websites."
      : "Preview only. Verify the TXT record in Manage websites before connecting your server.";
  if (!site.provisioned)
    return "Domain verified. Connect your website key in Manage websites to enable agent pairing.";
  if (!issuer)
    return "Domain and key verified. Use the hosted provider to sign in to an HTTPS website.";
  return "Domain and key verified. Pair an installation in the console to try sign-in.";
}

export default function Studio({
  issuer,
  registered,
  owner,
}: {
  issuer?: string;
  registered?: Site;
  owner: boolean;
}) {
  const [name, setName] = useState(registered?.name ?? "Boardwalk"),
    [site, setSite] = useState(
      registered?.origin ?? "https://boardwalk.example",
    ),
    [dark, setDark] = useState(true),
    [step, setStep] = useState(0),
    [copy, setCopy] = useState("Copy code"),
    [tab, setTab] = useState("HTML");
  let origin = "";
  try {
    let url = new URL(site);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash &&
      url.hostname.includes(".") &&
      site.trim().match(/^https:\/\/[^/?#]+\/?$/)
    )
      origin = url.origin;
  } catch {}
  if (registered) origin = registered.origin;
  const valid = !!origin && !!name.trim();
  const callback = registered?.callback ?? origin + "/auth/agent/callback";
  const colors = dark
    ? "background:#15161a;color:#fff"
    : "background:#fff;color:#15161a";
  const css =
    colors +
    ";box-sizing:border-box;width:100%;min-height:48px;border:1px solid " +
    (dark ? "#15161a" : "#858690") +
    ";border-radius:10px;padding:8px;display:inline-flex;align-items:center;justify-content:center;gap:8px;font:600 15px system-ui;text-decoration:none";
  const snippet =
    tab === "HTML"
      ? '<a href="/auth/agent/start" style="' +
        css +
        `"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 32 32" fill="currentColor"><path d="${markPath}"/></svg>Continue with Agent</a>`
      : tab === "React"
        ? `import { ContinueWithAgent } from "@agent/react";\nimport "@agent/react/button.css";\n\nexport function AgentLogin() {\n  return <ContinueWithAgent theme="${dark ? "dark" : "light"}" />;\n}`
        : JSON.stringify(
            {
              ...(registered
                ? {
                    client_id: registered.id,
                    issuer:
                      issuer ??
                      (registered.domain ? undefined : "http://127.0.0.1:4310"),
                    token_endpoint_auth_method:
                      registered.domain || registered.provisioned
                        ? "private_key_jwt"
                        : "client_secret_post",
                    environment: registered.environment,
                  }
                : {}),
              application: name.trim(),
              origin,
              redirect_uris: [callback],
              response_types: ["code"],
              scope: "openid",
            },
            null,
            2,
          );
  function reset() {
    setStep(0);
    setCopy("Copy code");
  }
  async function doCopy() {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopy("Copied");
    } catch {
      setCopy("Select code below");
    }
  }
  return (
    <>
      <header>
        <nav className="frame flex items-center justify-between">
          <div className="flex gap-3 items-center">
            <a href="/" className="studio-brand">
              <AgentMark />
              Agent
            </a>
            <span className="sep">/</span>
            <span className="muted text-sm">Button studio</span>
          </div>
          <a
            href="#guide"
            className="inline-flex items-center gap-2 text-sm font-semibold"
          >
            Setup guide <ArrowUpRight size={16} />
          </a>
        </nav>
      </header>
      <main className="frame">
        <div className="intro">
          <h1>Continue with Agent</h1>
          <p className="muted">{setupStatus(registered, issuer)}</p>
          <a
            className="inline-flex mt-3 font-semibold text-sm items-center gap-1 underline underline-offset-4"
            href={
              registered
                ? "/websites?client=" + registered.id
                : owner
                  ? "/websites"
                  : "/console?setup=website"
            }
          >
            {owner ? "Manage websites" : "Sign in to register a website"}{" "}
            <ArrowUpRight size={15} />
          </a>
        </div>
        <div className="studio">
          <section className="settings" aria-label="Configure website">
            <h2>Configuration</h2>
            <label htmlFor="app">Application name</label>
            <input
              id="app"
              readOnly={!!registered}
              autoComplete="off"
              value={name}
              maxLength={36}
              onChange={(e) => {
                setName(e.target.value);
                reset();
              }}
            />
            <label htmlFor="site">Website origin</label>
            <input
              type="url"
              id="site"
              readOnly={!!registered}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!origin}
              aria-describedby="url-help"
              value={site}
              maxLength={180}
              onChange={(e) => {
                setSite(e.target.value);
                reset();
              }}
            />
            <p id="url-help" className={origin ? "help" : "help error"}>
              {registered
                ? registered.domain
                  ? "Registered HTTPS website · Read only"
                  : "Registered development site · Read only"
                : origin
                  ? "Preview only. Register your website and verify its host in the console."
                  : "Enter an HTTPS origin without a path, such as https://app.example"}
            </p>
            <fieldset>
              <legend>Button theme</legend>
              <div className="grid grid-cols-2 gap-3">
                {["Dark", "Light"].map((title, i) => (
                  <button
                    key={title}
                    aria-pressed={dark === (i === 0)}
                    className="theme"
                    onClick={() => {
                      setDark(i === 0);
                      reset();
                    }}
                  >
                    <span className={i ? "swatch white" : "swatch"} />
                    {title}
                    {dark === (i === 0) && (
                      <Check className="ml-auto" size={16} />
                    )}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="callback">
              <div className="flex gap-2 items-center font-semibold">
                <KeyRound size={15} /> Callback URL
              </div>
              <code>{origin ? callback : "Check the website origin"}</code>
            </div>
          </section>
          <section className="stage" aria-label="Live preview">
            <div className="flex justify-between items-center">
              <span className="live">
                <i /> Interactive preview
              </span>
              <button className="reset" onClick={reset}>
                <RotateCcw size={14} /> Reset
              </button>
            </div>
            <div className="center">
              <div className="card" aria-live="polite">
                <span className="glyph">
                  {step === 2 ? (
                    <ShieldCheck />
                  ) : step === 1 ? (
                    <Fingerprint />
                  ) : (
                    <Layers />
                  )}
                </span>
                <h2>
                  {step === 0
                    ? "Sign in to " + (name.trim() || "your app")
                    : step === 1
                      ? "Continue as Atlas?"
                      : "Preview complete"}
                </h2>
                <p>
                  {step === 0
                    ? "Use your agent account to continue."
                    : step === 1
                      ? "Atlas will share a site-specific identity with " +
                        name.trim() +
                        "."
                      : "Your app would now open its own agent workspace."}
                </p>
                {step === 0 ? (
                  <button
                    disabled={!valid}
                    className={"action " + (dark ? "dark" : "light")}
                    onClick={() => setStep(1)}
                  >
                    <AgentMark />
                    Continue with Agent
                  </button>
                ) : step === 1 ? (
                  <>
                    <button className="action dark" onClick={() => setStep(2)}>
                      Allow preview <ChevronRight size={17} />
                    </button>
                    <button className="cancel" onClick={reset}>
                      <X size={14} /> Cancel
                    </button>
                  </>
                ) : (
                  <button className="action light" onClick={reset}>
                    Start over
                  </button>
                )}
              </div>
            </div>
            <p className="caption">
              Simulation only · No account or session is created
            </p>
          </section>
        </div>
        <section id="guide">
          <div className="flex gap-2 items-center">
            <Code2 size={22} />
            <h2>Setup guide</h2>
          </div>
          <div className="guidegrid">
            <ol>
              <li>
                {registered
                  ? "Select Settings for the client ID and exact callback. Keep client credentials on your server."
                  : "Register the exact callback in the console to connect your website."}
              </li>
              <li>
                Add the button and implement the server-side start route with
                your OIDC library.
              </li>
              <li>
                Validate the returned identity, then create or resume a separate
                agent account.
              </li>
              <li>
                <a
                  className="underline underline-offset-4"
                  href="/docs#website"
                >
                  Read the local integration guide
                </a>
              </li>
            </ol>
            <div className="codebox">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {["HTML", "React", "Settings"].map((t) => (
                  <button
                    key={t}
                    aria-pressed={tab === t}
                    onClick={() => {
                      setTab(t);
                      setCopy("Copy code");
                    }}
                  >
                    {t}
                  </button>
                ))}
                <button
                  className="ml-auto"
                  disabled={!valid}
                  onClick={doCopy}
                  aria-live="polite"
                >
                  <Copy size={14} />
                  {copy}
                </button>
              </div>
              <pre>{valid ? snippet : "Complete the configuration first."}</pre>
              {tab === "React" && (
                <a
                  href="/docs#sdk"
                  className="mt-4 inline-block text-sm text-white underline underline-offset-4"
                >
                  Install the React package
                </a>
              )}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
