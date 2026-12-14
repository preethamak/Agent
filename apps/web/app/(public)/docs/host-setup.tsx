"use client";

import { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

function Command({ command }: { command: string }) {
  const [state, setState] = useState<"ready" | "copied" | "manual">("ready");
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setState("copied");
    } catch {
      setState("manual");
    }
  }
  return (
    <div className="host-command">
      <div>
        <span>
          <Terminal size={16} aria-hidden="true" /> Project root
        </span>
        <button type="button" onClick={copy} aria-label="Copy setup command">
          {state === "copied" ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
          <span aria-live="polite">
            {state === "copied" ? "Copied" : "Copy"}
          </span>
        </button>
      </div>
      <pre>
        <code>{command}</code>
      </pre>
      {state === "manual" && (
        <span role="status">
          Select the command above and copy it manually.
        </span>
      )}
    </div>
  );
}

export function HostSetup() {
  const [examples, setExamples] = useState(false);
  const command =
    "npm run --silent python:codex" + (examples ? " -- --examples" : "");
  return (
    <div className="host-setup">
      <label>
        <input
          type="checkbox"
          checked={examples}
          aria-describedby="tools-summary"
          onChange={(event) => setExamples(event.target.checked)}
        />
        Include demo actions
      </label>
      <p id="tools-summary" aria-live="polite">
        {examples
          ? "Five tools. Codex can also add a book in Margin and save a revision in Fieldnotes."
          : "Three tools. Codex can check status, sign in and sign out."}
      </p>
      <Command key={command} command={command} />
    </div>
  );
}
