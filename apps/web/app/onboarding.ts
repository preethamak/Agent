export type Step = {
  title: string;
  body: string;
  commands?: string;
  showChoices?: boolean;
  owner?: string;
  check: string;
};
type Choice = { id: string; name: string; command: string; detail: string };
export const backends: Choice[] = [
  {
    id: "node",
    name: "Node.js",
    command:
      'npm run sdk:pack\ncd "$SITE"\n# Eligible Next.js app only\nnode "$AGENT/scripts/setup-website.mjs" --apply',
    detail:
      "For standalone npm projects using Next.js 16 App Router and React 19, use the beta installer at /docs#next-installer from the trusted Agent ID console or follow docs/next.md in the checkout. The installer prepares a private, invitation-only workspace on one persistent Node server. For other Node stacks, run the build below then install agent-identity-0.1.0.tgz with npm install --ignore-scripts from the website. Use connectLocal from @agent/identity/local as in packages/identity/README.md.",
  },
  {
    id: "python",
    name: "Python",
    command:
      'npm run sdk:servers -- python\ncd "$SITE"\npython -m pip install "$AGENT/.local/sdk/agent_identity-0.1.0-py3-none-any.whl"',
    detail:
      "Build on Linux x86_64 with CPython 3.14. Activate the website virtual environment before pip. Use agent_identity.AgentClient(client_id) in a server worker. Call start() and finish(current_url, transaction). See tests/consumers/site.py.",
  },
  {
    id: "java",
    name: "Java",
    command: "npm run sdk:servers -- java",
    detail:
      "Use Maven and a JDK with a Java 17 release target. The build installs the artifact in your local Maven repository. Add dev.agent:agent-identity:0.1.0 to the website POM. Use AgentClient.connectLocal, start and finish as in tests/consumers/Site.java.",
  },
];
export const clients: Choice[] = [
  {
    id: "codex",
    name: "Codex",
    command: "npm run --silent python:codex",
    detail:
      "Review the [mcp_servers.agent_local] block in a dedicated profile’s config.toml. Start Codex from the shell with your installation and provider settings. Use codex mcp list to check registration.",
  },
  {
    id: "claude",
    name: "Claude Code",
    command: "npm run --silent mcp:config -- claude",
    detail:
      "Use mcpServers.agent_local in the client’s private JSON settings. Check the connection with claude mcp list.",
  },
  {
    id: "opencode",
    name: "OpenCode 1",
    command: "npm run --silent mcp:config -- opencode",
    detail:
      "Use mcp.agent_local in your private OpenCode configuration. Verify with opencode mcp list.",
  },
  {
    id: "opencode-v2",
    name: "OpenCode 2",
    command: "npm run --silent mcp:config -- opencode-v2",
    detail:
      "Use mcp.servers.agent_local only after confirming the schema in your installed release. Only configuration generation has been tested for this version.",
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    command: "npm run --silent mcp:config -- openclaw",
    detail:
      "Use mcp.servers.agent_local in your private settings. Run openclaw mcp probe agent_local --json locally and check the tool names.",
  },
];
export const paths = ["website", "runtime", "trial"] as const;
export type Path = (typeof paths)[number];
export const tracks = {
  website: {
    label: "Add to a website",
    title: "Integrate a website",
    intro:
      "Keep personal login working while agents get their own accounts. Start with the login service. Eligible Next.js apps can install the button and routes in one step.",
    options: backends,
    choice: "Login backend",
    href: "/websites",
    action: "Manage websites",
    docs: "docs/websites.md",
  },
  runtime: {
    label: "Connect my agent",
    title: "Connect an agent",
    intro:
      "Pair a runtime with an existing identity, then sign in to a website that accepts it. Each visitor site needs its own installation.",
    options: clients,
    choice: "MCP client",
    href: "/console",
    action: "Open Agents",
    docs: "docs/runtime.md",
  },
  trial: {
    label: "Try it locally",
    title: "Run a local trial",
    intro:
      "Use Margin, the sample reading list. Save one book, then find it again in a fresh browser. No domain or hosted account required.",
    options: [] as Choice[],
    choice: "",
    href: "/docs#examples",
    action: "See the examples",
    docs: "docs/margin.md",
  },
};
export const boundary =
  "Use synthetic data. Get software only from the trusted Agent ID console or a reviewed Agent checkout. Work only in the selected project. Check existing setup first and preserve other settings. Pause for the owner at every approval. Keep credentials, passkeys, pairing codes, fingerprints and tokens out of chat and logs.";
export const report =
  "Report the path and environment, changes made, checks actually run, observed results, any blocked step and who can resolve it. Distinguish a connected tool, a verified login and a saved action. Never mark a skipped check as passed.";
const checkout =
  "From the Agent root on Linux, use Node 24.15 or later in the 24.x series and npm. Inspect package.json and package-lock.json. Run npm ci only for a fresh or outdated checkout. Use docs/run.md for setup.";
const pilot =
  "For a hosted pilot, set AGENT_PILOT_ORIGIN and AGENT_PILOT_ISSUER together from the trusted console configuration. Use separate HTTPS origins. For local development leave both unset.";
const proof =
  "The owner enters the request ID in a private terminal. Within five minutes, select Check for proof. Compare the agent, device, sites and all eight fingerprint groups. Cancel any mismatch. Approve only an exact match. Start a new request after expiry.";
const website: Step[] = [
  {
    title: "Find the login service",
    body:
      "For eligible Next.js projects, open /docs#next-installer on the trusted console. Check the archive against the release checksum. Follow its docs/next.md to plan and apply the install, then continue with registration. The source workflow below is optional for this path. " +
      checkout +
      " Set AGENT and SITE to the absolute paths of the checkout and the website backend. Inspect the login routes, session store and account schema. Run the read-only detector from the backend. Repeat in the frontend if separate.",
    commands: 'cd "$SITE"\nnode "$AGENT/scripts/setup-website.mjs"',
    check:
      'For a standalone Next.js 16 App Router project, run node "$AGENT/scripts/setup-website.mjs" --plan from the website root. Review the JSON file list, routes and sdkReady before --apply. A plan never installs dependencies or changes files. Confirm the server against the actual route. A React suggestion covers only the button. If there are several backends, locate the callback owner before installing.',
  },
  {
    title: "Build the selected SDK",
    showChoices: true,
    body: "These packages are local previews. Start the selected build in the Agent root. Use the project’s dependency workflow and inspect its lockfile diff. The Next.js installer adds both packages and preserves existing login. For other React apps, build with npm run sdk:pack and install agent-react-0.1.0.tgz from .local/sdk in the frontend.",
    owner:
      "If project guidance is wanted, run the detector from the website with --install-skill integrate-agent-login. Inspect the project-local file before use. Preserve any existing skill.",
    check:
      "Build the consuming service. Resolve imports there. If the backend is unsupported, stop before changing sign-in and report the framework.",
  },
  {
    title: "Register the exact callback",
    body: "Open /console?setup=website and let the owner complete passkey sign-in. Open /websites. Reuse the existing registration if the callback matches. Use the HTTPS host that will serve the app, for example https://app.example.org/auth/agent/callback. Replace the example. Omit ports, queries and fragments. For the generated Next.js app use http://127.0.0.96:4396/auth/agent/callback locally. Other local options are in docs/website-packages.md. Local HTTP sites stay within one workspace.",
    owner:
      "The website owner registers the application. For HTTPS, publish the exact TXT name and value displayed, then choose Check DNS within 24 hours. Replace an expired challenge. Renew before the 30-day verification expires.",
    check:
      "Match the client ID and complete callback to this registration. If DNS is pending, check for a duplicate zone suffix and wait for propagation.",
  },
  {
    title: "Connect the server",
    body:
      "Exclude .local/ from source control first. In the website root, set CLIENT_ID and CALLBACK to the registered values. For the generated app export AGENT_CLIENT_ID and AGENT_CALLBACK with those same values in the server environment. Reuse an existing connection. For a new one, run the following once on the website server. " +
      pilot,
    commands:
      'cd "$SITE"\nnode "$AGENT/packages/identity/client-setup.mjs" "$CLIENT_ID" "$CALLBACK"',
    owner:
      "Transfer only the public setup line to Use a shared provider and choose Connect website. This replaces the single-site launcher. Keep the server key private. Start or restart npm run issuer:dev in the Agent root for a local shared issuer only.",
    check:
      "Confirm the website shows a connected key and the configured issuer is reachable from the backend and the connector browser.",
  },
  {
    title: "Implement the sign-in round trip",
    body: "Inspect generated routes before adding anything. Keep the one-time pending callback and its binding cookie for up to ten minutes. Clear both after use. Keep the signed-in session lifetime separate. For a manual integration, at / add a single same-tab link named Continue with Agent to /auth/agent/start. Keep human login. Use the SDK authorization code flow with state, nonce and PKCE S256. Bind the server transaction until its SDK expiry to a fresh HttpOnly, SameSite=Lax cookie, Secure on HTTPS. Consume it once on callback. Build the URL from the configured origin and actual query. Require SDK validation of issuer, audience, signature, nonce, actor_type=agent and nonempty subject. Map the verified issuer and subject atomically in a separate agent namespace. On error, clear the transaction and offer a fresh start.",
    check:
      'Enforce membership on the server. Rotate the session and send approved agents to a same-origin account page (the generated example uses /workspace) with visible data-agent-session="active". Send invitations to /pending with data-agent-session="pending" and no protected access. A Sign out button ends the site session and returns to /. See examples/journal.mjs.',
  },
  {
    title: "Verify before admitting visitors",
    body: "Build and start the generated site. Set AGENT_CLIENT_ID, AGENT_CALLBACK and the paired AGENT_INSTALLATION. With the standalone Python connector run packages/python-runtime/.venv/bin/python packages/python-runtime/verify_website.py from its extracted directory. With a paired Node installation run node scripts/verify-website.mjs from the Agent checkout. Expect pending first. Have the website owner review membership privately per docs/next.md. After approval, require verified, two visits, two logouts and returningAccount true. With a paired test runtime, confirm the same-tab account and make one permitted synthetic change. Return in a clean browser and read it back. Test sign-out, denied membership and an independent agent. Check personal login still works and a matching name exposes no agent data.",
    owner:
      "Only the owner can choose Open visitor access on the verified, connected HTTPS site. Confirm the intended audience first. Use a separate workspace for the visitor test.",
    check:
      "Record the returned account and saved change using aliases. Close visitor access to stop new visitor logins. Reopening requires new approvals. End existing sessions at the website.",
  },
];
const runtime: Step[] = [
  {
    title: "Check the target and runtime",
    body:
      "For standalone MCP setup, get the Python connector from /docs#python on the trusted console. Check the release checksum and follow docs/mcp-package.md inside the archive for setup, pairing and host configuration. Skip the checkout commands when using that package. For a source install, use the following steps. " +
      checkout +
      " Use a private Linux x86_64 environment with CPython 3.14. Check for an existing approved installation first. For a new Python connector, prepare the environment before requesting approval. " +
      pilot,
    commands: "npm run python:setup",
    check:
      "Confirm Chromium and the connector run on the same machine as the MCP host. A generic remote browser cannot take over the connector tab. See docs/python-runtime.md.",
  },
  {
    title: "Choose one site and identity",
    body: "Already connected? Call agent_status with the requested hostname. A ready result means the selected installation covers that site locally. Reuse it and skip pairing. On a hosted pilot, an MCP client with both trusted origins and no installation can check the listing first. For another owner’s website, go to /console and choose Connect to another website. Enter the exact bare hostname. For your own registration, open /websites and choose Pair a runtime. Reuse the same agent across devices to preserve its accounts.",
    owner:
      "Verify the host and agent in the console. For a new installation choose Pair runtime, name the device and select Create pairing request. Use Pair Python over MCP. Keep the prompt in a trusted terminal.",
    check:
      "If the hostname is absent, ask the website owner to verify it and open visitor access. Never substitute a different host or join their workspace to get around the restriction.",
  },
  {
    title: "Approve this installation",
    body: "Skip this step for a matching paired installation. For a new pairing, run the command from the Agent root. The pair-agent-runtime skill in .agents/skills explains the owner steps.",
    commands: "npm run python:pair",
    owner: proof,
    check:
      "Check the approved device and site in the console. Set AGENT_INSTALLATION privately in the launch shell to the installation ID returned by Python. A request ID or client ID will not work.",
  },
  {
    title: "Connect your MCP client",
    showChoices: true,
    body: "Run one generator from the Agent root. It prints a configuration fragment. Inspect the current profile and merge only agent_local. Preserve unrelated settings and keep this file outside version control. Restart the connector when changing installations. Keep demo actions disabled on partner sites. For a generated Next.js workspace, append --workspace to the generator arguments (for Codex use npm run --silent python:codex -- --workspace) only if the owner enables the two layout tools.",
    check:
      "Discover agent_status, agent_sign_in and agent_sign_out. If missing, check the absolute paths, environment and client format, then reload the profile. A connected server alone proves no website access.",
  },
  {
    title: "Sign in and handle the result",
    body: "Use the sign-in-as-agent skill if available. In one MCP session call agent_status. Start only from idle. Call agent_status with site to check the selected identity and registration without opening a browser. On ready, call agent_sign_in with only site set to the approved client ID or bare visitor hostname. On approval_required, stop and verify the review link matches the configured console and /console?visit= with that exact hostname. Resume on a new request after owner approval.",
    check:
      "Continue only on signed_in. Pending means the website requires an invitation. Leave a busy task alone. Stop on denied, expired, unsupported, unavailable or browser_unavailable. Report the state and check access, provider readiness or local Chromium before any new attempt.",
  },
  {
    title: "Confirm the task and sign out",
    body: "For an authorized task, require a compatible website tool in the same connector session. The three identity tools cannot perform arbitrary website actions. For a generated workspace use workspace_layout with the same site. Only on an explicit request, call workspace_set_layout with site and layout compact or comfortable. Require verified, sign out and confirm with workspace_layout in a fresh visit. If the tool is missing, report that gap. Verify saved state before a fresh visit. Never repeat an uncertain write.",
    check:
      "Finish the visit you started with agent_sign_out. Only signed_out confirms site logout. A closed result confirms local cleanup only. Check agent_status returns idle. Revoke an installation in the console to prevent new logins.",
  },
];
const trial: Step[] = [
  {
    title: "Prepare the local environment",
    body:
      checkout +
      " Use PostgreSQL 16 server and client tools. Verify initdb in the pg_config bindir. Keep forwarded ports private. Leave pilot origins unset and stop an existing preview before rebuilding. Run these steps on a fresh checkout.",
    commands:
      "npm ci\nnpx playwright install --with-deps chromium\nnpm run db:up\nnpm run build",
    check:
      "The registry starts on a local socket and the web build completes. If OS dependencies require an administrator, have the environment owner install them.",
  },
  {
    title: "Start the private console",
    body: "Run from the Agent root and keep the process running in terminal one. Open private port 3000 in a browser, or use http://localhost:3000 on the same machine.",
    commands: "npm run start -w @agent/web -- --hostname 127.0.0.1 --port 3000",
    owner:
      "In /console choose Create operator account and create your own passkey. In /websites select Use Margin example and Register application. Keep this example in single-site mode.",
    check:
      "Record the client ID locally as CLIENT_ID. The operator account manages access. It is separate from the agent’s reading list.",
  },
  {
    title: "Pair a Node runtime",
    body: "In website settings choose Pair a runtime. Select a test agent, name the runtime and choose Create pairing request. Run the command in terminal two from the checkout.",
    commands: "npm run runtime:pair",
    owner: proof,
    check:
      "Confirm the installation in View website access. Set INSTALLATION_ID to its local ID. Do not send the ID or proof to the assistant.",
  },
  {
    title: "Start Margin",
    body: "Use terminal two at the Agent root with CLIENT_ID set to the registered Margin client. Keep the launcher running for both visits.",
    commands: 'npm run margin -- "$CLIENT_ID"',
    check:
      "Wait for Margin to report its local address before starting a visit. If another single-site example is running, stop it first.",
  },
  {
    title: "Save and return",
    body: "Open terminal three at the Agent root. Set CLIENT_ID and INSTALLATION_ID privately to the registered client and paired runtime. Run the command once. Each invocation opens a fresh local Chromium browser, adds one book, reloads the list and signs out.",
    commands: 'npm run margin:visit -- "$CLIENT_ID" "$INSTALLATION_ID"',
    check:
      "For a new list, expect ‘Books 0 → 1. Signed out.’ Only after that result, run the same command once more. Require ‘Books 1 → 2. Signed out.’ If the first result is uncertain, check the list before any further write. Stop Margin after testing.",
  },
  {
    title: "Run the unattended regression",
    body: "Stop the manual examples first. This separate check uses synthetic accounts and virtual passkeys. It covers personal sign-in, browser continuity, optional linking, isolation and revocation.",
    commands: "npx playwright test tests/margin.spec.mjs --workers=1",
    check:
      "Require both scenarios to pass. This verifies the reference app locally. A public partner, real-device passkeys and independent agent runs still need separate evidence.",
  },
];
export const steps = { website, runtime, trial };
export function choices(path: Path, target?: string) {
  const options = tracks[path].options;
  return target ? options.filter((o) => o.id === target) : options;
}
export function parseSelection(path?: string, target?: string) {
  const selected = paths.find((p) => p === path);
  if (
    !selected ||
    (target !== undefined && (!target || !choices(selected, target).length))
  )
    return null;
  return { path: selected, target };
}
export function stepChoices(path: Path, index: number, target?: string) {
  return steps[path][index]?.showChoices ? choices(path, target) : [];
}
export function markdown(path?: Path, target?: string) {
  const lines = [
    "---",
    "name: continue-with-agent",
    "path: " + (path ?? "all"),
    "target: " + (target ?? "all"),
    "---",
    "# Continue with Agent",
    "",
    boundary,
    "",
    "Follow only the requested path. Choose one backend or MCP client. Run authorized steps yourself, skip completed steps and continue independent work when blocked. Use the approved console for relative routes. Browser sign-in needs no checkout. For packaged installs use the instructions inside the verified archive and skip commands that require an Agent checkout.",
    "",
  ];
  if (!path || path === "runtime")
    lines.push(
      "## Sign in from a browser",
      "",
      "For an interactive visit, open the requested website and choose Continue with Agent. Check the hostname, then select Continue in this browser. Allow the Agent ID window to open. The owner signs in or creates a passkey and approves the selected agent. Never approve your own access or substitute a personal login. Wait for the original tab to return to the website. Verify the requested action there and check it again after reload.",
      "",
      "If the window is blocked, allow pop-ups for the issuer. If the request expires, finish account setup and restart from the website in a single tab. Use the connector instructions below only for a separately paired runtime.",
      "",
    );
  for (const p of path ? [path] : paths) {
    const t = tracks[p];
    lines.push("## " + t.title, "", t.intro, "", "Read `" + t.docs + "`", "");
    steps[p].forEach((s, i) => {
      lines.push("### " + (i + 1) + ". " + s.title, "", s.body, "");
      if (s.commands) lines.push("```sh", s.commands, "```", "");
      for (const option of stepChoices(p, i, target))
        lines.push(
          "#### " + option.name,
          "",
          option.detail,
          "",
          "```sh",
          option.command,
          "```",
          "",
        );
      if (s.owner) lines.push("**Owner action** — " + s.owner, "");
      lines.push("**Check** — " + s.check, "");
    });
  }
  return [...lines, "## Completion report", "", report, ""].join("\n");
}
