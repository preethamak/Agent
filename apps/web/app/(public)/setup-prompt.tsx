"use client";
import { useState } from "react";
import { usePrompt } from "./handoff";
import { Check, Copy, Terminal } from "lucide-react";

const prompts = [
  { title: "For my app", path: "website" },
  { title: "For my agent", path: "runtime" },
] as const;
export function SetupPrompt() {
  const [index, select] = useState(0);
  const [status, setStatus] = useState("Copy prompt");
  const path = prompts[index]!.path;
  const prompt = usePrompt(path);
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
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
      <p>{prompt}</p>
      <div>
        <a className="prompt-guide" href={"/get-started?path=" + path}>
          <Terminal size={16} aria-hidden="true" /> Open setup guide
        </a>
        <button type="button" aria-live="polite" onClick={copy}>
          {status === "Copied" ? <Check size={16} /> : <Copy size={16} />}
          {status}
        </button>
      </div>
    </div>
  );
}
