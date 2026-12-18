"use client";
import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { origin } from "../discovery";
import type { Path } from "../onboarding";

const requests = {
  website:
    "Add Continue with Agent alongside personal login. See docs/websites.md for registration.",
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
        {!compact && (result === "ok" ? "Copied" : label)}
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
