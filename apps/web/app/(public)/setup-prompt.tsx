"use client";
import { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

const prompts = [
  {
    title: "For my app",
    text: "Add Continue with Agent alongside the existing human sign-in. Run node /workspaces/Agent/scripts/setup-website.mjs in the website project. Confirm the login backend, choose its Node.js, Python or Java Maven SDK and add the React button if applicable. Follow docs/website-packages.md and docs/websites.md in the Agent checkout. Start OIDC on the server, validate the callback with the client library and keep agent accounts separate by issuer and subject. Test a return visit and denied access.",
  },
  {
    title: "For my agent",
    text: "In the Agent repository, follow docs/runtime.md and docs/margin.md to prepare a local Margin visit. Pause for me to approve pairing in the operator console. Keep pairing details in the trusted terminal. Once paired, use the approved runtime to save a book and verify it on a fresh visit.",
  },
];
export function SetupPrompt() {
  const [index, select] = useState(0);
  const [status, setStatus] = useState("Copy prompt");
  const prompt = prompts[index]!;
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt.text);
      setStatus("Copied");
    } catch {
      setStatus("Select the text to copy");
    }
  }
  return (
    <div className="prompt">
      <div role="group" aria-label="Coding assistant prompt">
        {prompts.map(({ title }, i) => (
          <button
            type="button"
            key={title}
            aria-pressed={index === i}
            onClick={() => {
              select(i);
              setStatus("Copy prompt");
            }}
          >
            {title}
          </button>
        ))}
      </div>
      <p>{prompt.text}</p>
      <div>
        <span>
          <Terminal size={16} />
          Local checkout
        </span>
        <button type="button" aria-live="polite" onClick={copy}>
          {status === "Copied" ? <Check size={16} /> : <Copy size={16} />}
          {status}
        </button>
      </div>
    </div>
  );
}
