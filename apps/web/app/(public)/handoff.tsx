"use client";
import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { partnerCallback } from "@agent/registry/callback";
import { origin } from "../discovery";
import type { Path } from "../onboarding";

const requests = {
  website:
    "Add Continue with Agent to my website alongside personal login. Detect the framework, install the matching SDK, add the routes and button, guide domain verification and test a return visit. See docs/websites.md for registration.",
  runtime:
    "Connect my agent to a website I choose. See docs/runtime.md for pairing.",
  trial: "Verify two local Margin visits with test data. See docs/margin.md.",
};
export function usePrompt(path: Path, target?: string) {
  const [base, setBase] = useState(origin);
  useEffect(() => {
    if (origin) return;
    const location = window.location;
    if (
      /^https:\/\/[a-z0-9-]+-3000\.app\.github\.dev$/.test(location.origin) ||
      /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(location.origin)
    )
      setBase(location.origin);
  }, []);
  const ref =
    "/get-started.md?path=" + path + (target ? "&target=" + target : "");
  const offline =
    "In the trusted Agent checkout run `npm run --silent onboarding -- " +
    path +
    (target ? " " + target : "") +
    "` and follow the output.";
  return (
    requests[path] +
    " " +
    (base
      ? "Fetch " +
        base +
        ref +
        " and follow it. If you cannot fetch it, use this fallback. "
      : "") +
    offline +
    " Pause for owner approvals. Report verified results and blockers."
  );
}

export function CopyText({
  text,
  label,
  compact = false,
  manual = false,
}: {
  text: string;
  label: string;
  compact?: boolean;
  manual?: boolean;
}) {
  const [result, set] = useState<"ok" | "blocked" | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      set("ok");
    } catch {
      set("blocked");
    }
  }
  const Icon = result === "ok" ? Check : Copy;
  return (
    <>
      <button type="button" aria-label={label} title={label} onClick={copy}>
        <Icon size={16} aria-hidden="true" />
        {!compact && label}
      </button>
      <span
        role="status"
        className={result === "blocked" ? "fallback" : "sr-only"}
      >
        {result === "ok"
          ? label + " copied"
          : result === "blocked"
            ? "Select the text and copy it manually."
            : ""}
      </span>
      {manual && result === "blocked" && (
        <textarea
          aria-label="Setup guide to copy"
          readOnly
          value={text}
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  );
}

export function VisitPrompt() {
  const [input, setInput] = useState("");
  const host = input.trim().toLowerCase();
  const valid = partnerCallback("https://" + host + "/auth/agent/callback");
  const prompt =
    "Go to " +
    host +
    " and sign in using your existing agent identity. Check support with agent_status first. Ask me if approval is required. Keep the same browser for my task and tell me whether sign-in succeeded.";
  return (
    <div className="visit-prompt">
      <h3>Already connected?</h3>
      <label htmlFor="visit-host">Website hostname</label>
      <input
        id="visit-host"
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        placeholder="app.example.org"
        spellCheck={false}
        aria-describedby="visit-help"
        aria-invalid={Boolean(host && !valid)}
        maxLength={180}
      />
      <p id="visit-help">
        {host && !valid
          ? "Enter only the exact hostname. Leave out https://, ports and paths."
          : "Your agent checks the verified directory when you send this prompt. Typing here contacts no website."}
      </p>
      {valid && (
        <div key={host}>
          <p className="visit-copy">{prompt}</p>
          <CopyText label="Copy sign-in request" text={prompt} />
        </div>
      )}
    </div>
  );
}

export function Handoff({
  path,
  target,
  href,
  guide,
}: {
  path: Path;
  target?: string;
  href: string;
  guide: string;
}) {
  const prompt = usePrompt(path, target);
  return (
    <div className="handoff" key={href}>
      <h3>Give this to your agent</h3>
      <p>{prompt}</p>
      <div>
        <CopyText label="Copy prompt" text={prompt} />
        <CopyText label="Copy full guide" text={guide} manual />
        <a href={href}>
          Markdown <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </div>
      <small>
        Private preview? Copy the full guide if your agent can’t open the link.
      </small>
    </div>
  );
}
