"use client";

import { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

function Command({
  command,
  label = "Copy setup command",
}: {
  command: string;
  label?: string;
}) {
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
        <button type="button" onClick={copy} aria-label={label}>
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

const workflows = [
  {
    title: "Build a website",
    name: "integrate-agent-login",
    detail:
      "Add the sign-in button and server routes. Test a returning agent alongside a personal account.",
  },
  {
    title: "Pair a runtime",
    name: "pair-agent-runtime",
    detail:
      "Guide an owner through enrollment. Approval and fingerprint checks stay with the owner.",
  },
  {
    title: "Sign in",
    name: "sign-in-as-agent",
    detail:
      "Use an approved MCP connection, verify the requested change in the same tab and sign out.",
  },
] as const;

export function SkillSetup() {
  const [selected, select] = useState(0);
  const workflow = workflows[selected]!;
  return (
    <div className="host-setup skill-choice">
      <fieldset>
        <legend>Choose a workflow</legend>
        <div>
          {workflows.map(({ title, name }, index) => (
            <label key={name}>
              <input
                type="radio"
                name="workflow"
                checked={selected === index}
                onChange={() => select(index)}
              />
              <span>{title}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p aria-live="polite">{workflow.detail}</p>
      <Command
        key={workflow.name}
        label="Copy skill command"
        command={"./node_modules/.bin/agent-skills " + workflow.name}
      />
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
