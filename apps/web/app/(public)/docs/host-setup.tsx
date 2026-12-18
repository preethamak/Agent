"use client";

import { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

function Command({
  command,
  label = "Copy setup command",
  context = "Project root",
}: {
  command: string;
  label?: string;
  context?: string;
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
          <Terminal size={16} aria-hidden="true" /> {context}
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

const packages = [
  {
    title: "Node.js",
    build: "npm run sdk:pack",
    install:
      "npm install --ignore-scripts /workspaces/Agent/.local/sdk/agent-identity-0.1.0.tgz",
    detail:
      "Use the server SDK in Node 24.15+ within 24.x. For Next.js, keep it in server routes.",
    snippet:
      'import { connectLocal } from "@agent/identity/local";\n\nconst client = await connectLocal(clientId);\nconst { location, transaction } = await client.start();',
  },
  {
    title: "Python",
    build: "npm run sdk:servers -- python",
    install:
      "python -m pip install /workspaces/Agent/.local/sdk/agent_identity-0.1.0-py3-none-any.whl",
    detail:
      "Build the wheel with CPython 3.14 on Linux x86_64. Install it in your website’s virtual environment.",
    snippet:
      "from agent_identity import AgentClient\n\nclient = AgentClient(client_id)\nlocation, transaction = client.start()",
  },
  {
    title: "Java",
    build: "npm run sdk:servers -- java",
    install:
      "<dependency>\n  <groupId>dev.agent</groupId>\n  <artifactId>agent-identity</artifactId>\n  <version>0.1.0</version>\n</dependency>",
    detail:
      "Build with a JDK and Maven. The build installs the Java 17 library in your local Maven repository. Add the dependency to your website’s POM.",
    snippet:
      'import dev.agent.identity.AgentClient;\nimport java.nio.file.Path;\n\nvar client = AgentClient.connectLocal(Path.of(".local"), clientId);\nvar login = client.start();',
  },
  {
    title: "React",
    build: "npm run sdk:pack",
    install:
      "npm install --ignore-scripts /workspaces/Agent/.local/sdk/agent-react-0.1.0.tgz",
    detail:
      "Add the React 19 button beside personal sign-in. Choose a server SDK separately to handle the callback.",
    snippet:
      'import { ContinueWithAgent } from "@agent/react";\nimport "@agent/react/button.css";\n\nexport function AgentLogin() {\n  return <ContinueWithAgent />;\n}',
  },
] as const;

function Picker({
  choices,
  value,
  change,
  name,
  legend,
}: {
  choices: readonly { title: string }[];
  value: number;
  change: (value: number) => void;
  name: string;
  legend: string;
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div>
        {choices.map(({ title }, index) => (
          <label key={title}>
            <input
              type="radio"
              name={name}
              checked={value === index}
              onChange={() => change(index)}
            />
            <span>{title}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function PackageSetup() {
  const [index, select] = useState(0);
  const item = packages[index]!;
  return (
    <div className="host-setup skill-choice package-setup">
      <Picker
        choices={packages}
        name="package"
        value={index}
        change={select}
        legend="Choose a package"
      />
      <p aria-live="polite">{item.detail}</p>
      <div key={item.title} className="package-commands">
        <Command
          command={item.build}
          label="Copy build command"
          context="Agent checkout"
        />
        <Command
          command={item.install}
          label="Copy installation"
          context={item.title === "Java" ? "pom.xml" : "Website project"}
        />
        <details>
          <summary>
            {item.title === "React" ? "Render the button" : "Start a sign-in"}
          </summary>
          <pre>
            <code>{item.snippet}</code>
          </pre>
          {item.title === "React" ? (
            <p>
              The button opens <code>/auth/agent/start</code> on your site.{" "}
              <a href="/integrate">Customize the button</a>.
            </p>
          ) : (
            <p>
              After registration, bind the transaction to the browser on the
              server. Consume it once on the exact callback and call{" "}
              <code>finish</code>. See <code>docs/website-packages.md</code> for
              both routes.
            </p>
          )}
        </details>
      </div>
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
      <Picker
        choices={workflows}
        name="workflow"
        value={selected}
        change={select}
        legend="Choose a workflow"
      />
      <p aria-live="polite">{workflow.detail}</p>
      <Command
        key={workflow.name}
        label="Copy skill command"
        command={
          "node /workspaces/Agent/scripts/setup-website.mjs --install-skill " +
          workflow.name
        }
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
          ? "Six tools. Codex can also check saved counts, add a book in Margin and save a revision in Fieldnotes."
          : "Three tools. Codex can check status, sign in and sign out."}
      </p>
      <Command key={command} command={command} />
    </div>
  );
}
