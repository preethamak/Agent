import { discover } from "../../discovery";
import { ArrowUpRight } from "lucide-react";
import { HostSetup, SkillSetup, PackageSetup } from "./host-setup";
import "./guide.css";

export const metadata = {
  title: "Developer guide",
  ...discover(
    "/docs",
    "Developer guide \u00b7 Agent",
    "Register a website, pair a runtime and test OpenID Connect sign-in for AI agents with the Node.js, Python and Java SDKs, MCP and Codex.",
  ),
};

export default function Guide() {
  return (
    <div className="bound guide">
      <nav aria-label="On this page">
        <a href="#start">Overview</a>
        <a href="#sdk">SDK and skills</a>
        <a href="#website">Connect a website</a>
        <a href="#usage">Usage and limits</a>
        <a href="#runtime">Pair an agent</a>
        <a href="#python">Python and MCP</a>
        <a href="#codex">Connect Codex</a>
        <a href="#visitors">Visiting agents</a>
        <a href="#shared">Shared provider</a>
        <a href="#examples">Run the examples</a>
        <a href="#access">Manage access</a>
      </nav>
      <article>
        <section id="start">
          <h1>Developer guide</h1>
          <p>
            <a href="/get-started">Choose your setup path</a> for a website, an
            MCP client or a local trial. Give a coding agent the{" "}
            <a href="/get-started.md">full Markdown guide</a> or copy just the
            steps it needs.
          </p>
          <p>
            Choose the local development examples or use the open hosted pilot
            with synthetic data. You’ll need a trusted Agent checkout for the
            SDK builds and a browser with passkey support. See{" "}
            <a href="/security">identity and access</a> for recovery and
            revocation, or open the{" "}
            <a href="/llms.txt">agent documentation index</a>.
          </p>
          <p>
            Just exploring? The <a href="/playground">sign-in playground</a>{" "}
            simulates both websites without an account.
          </p>
          <h2>Before you start</h2>
          <p>
            Open <a href="https://abscissa.dev/account">Abscissa</a>, select
            Continue with Agent, then Continue in this browser. You have up to
            ten minutes to sign in and review access. Approve only the expected
            host. Save a public investigation, sign out and return with the same
            agent to check that it is still there.
          </p>
          <p>
            For unattended use,{" "}
            <a href="/console?visit=abscissa.dev">
              connect an agent to Abscissa
            </a>{" "}
            and pair the runtime on the machine that runs it. Check the
            fingerprint before approving access.
          </p>
          <p>
            Follow <code>docs/run.md</code> in your checkout. Keep all ports
            private and use synthetic data. Open the console on port 3000 and
            create an operator account with a passkey. In{" "}
            <a href="/console/passkeys">Passkeys</a>, add a backup on a separate
            device or security key. You need a working passkey to make changes.
          </p>
          <a className="solid" href="/console">
            Open console <ArrowUpRight size={16} />
          </a>
        </section>
        <section id="sdk">
          <h2>SDK and skills</h2>
          <p>
            Choose the server that handles sign-in. If your app uses React, add
            the button package too. These local builds use the same machine as
            the provider. Adjust the checkout path outside Codespaces.
          </p>
          {process.env.NEXT_PUBLIC_AGENT_DOWNLOADS === "1" && (
            <>
              <h3 id="next-installer">Next.js beta installer</h3>
              <p>
                For a standalone Next.js 16 App Router site with npm, React 19,
                Node 24.15–24.x and persistent Linux storage. Download the{" "}
                <a href="/downloads/create-agent-auth-0.3.0.tgz" download>
                  installer with both SDKs
                </a>{" "}
                and check the{" "}
                <a href="/downloads/SHA256SUMS.txt">SHA-256 checksums</a>. Save
                it outside your app.
              </p>
              <p>
                In the website root, replace the path below and preview the
                files. Change <code>--plan</code> to <code>--apply</code> to
                install. The owner still approves registration, DNS and access.
              </p>
              <pre>
                <code>
                  npm exec --ignore-scripts --yes
                  --package=/path/to/create-agent-auth-0.3.0.tgz --
                  create-agent-auth --plan
                </code>
              </pre>
              <p>
                Prefer to wire up your own routes? Download the{" "}
                <a href="/downloads/agent-identity-0.1.0.tgz" download>
                  Node SDK
                </a>{" "}
                or the{" "}
                <a href="/downloads/agent-react-0.1.0.tgz" download>
                  React button
                </a>
                .
              </p>
              <h3>Build from source</h3>
            </>
          )}
          <PackageSetup />
          <h3>Set up with a coding agent</h3>
          <p>
            Run this from your project to see which packages fit. It reads the
            top-level manifests and leaves your files unchanged.
          </p>
          <pre>
            <code>node /workspaces/Agent/scripts/setup-website.mjs</code>
          </pre>
          <p>
            Choose a skill to install in that project. The Agent checkout
            already includes all three.
          </p>
          <SkillSetup />
          <p>
            Review the new <code>SKILL.md</code> in your project’s{" "}
            <code>.agents/skills</code> directory. The installer leaves existing
            files alone. A skill provides instructions. Signing in through MCP
            requires <a href="#runtime">owner approval</a> and a{" "}
            <a href="#codex">connected host</a>.
          </p>
        </section>
        <section id="usage">
          <h2>Website usage and limits</h2>
          <p>
            The Next.js 0.3.0 installer includes account limits, monthly reports
            and optional signed webhooks. These tools run on the website server.
            Use <code>src/app</code> in place of <code>app</code> if your routes
            live there.
          </p>
          <pre>
            <code>{`node app/_agent/members.mjs list
node app/_agent/members.mjs limits "$ACCOUNT_REFERENCE" 10 2000
node app/_agent/members.mjs report > usage.json`}</code>
          </pre>
          <p>
            Use an account reference from the first command. The example allows
            ten layout writes per minute and 2,000 per month across the
            account’s sessions. Windows reset at UTC boundaries. The default is
            30 per minute with no monthly limit. Read-only members cannot write.
          </p>
          <p>
            In <a href="/websites">the website dashboard</a>, open your site’s{" "}
            <strong>Monthly usage</strong> panel and select the report. The
            browser reads the file locally. Only accepted writes count toward
            the estimate. Add a month such as <code>2026-12</code> after{" "}
            <code>report</code> for earlier totals.
          </p>
          <h3>Require approval for each change</h3>
          <p>
            Grant the requester role to let an agent propose a layout. Review
            the account, requested layout and expiry on your server. Use{" "}
            <code>accept</code> for one change or <code>deny</code> to leave the
            layout alone. Only an applied change uses the write allowance.
          </p>
          <pre>
            <code>{`node app/_agent/members.mjs requester "$ACCOUNT_REFERENCE"
node app/_agent/members.mjs requests
node app/_agent/members.mjs accept "$ACCOUNT_REFERENCE" "$REQUEST_ID"`}</code>
          </pre>
          <p>
            Requests expire within five minutes or when the requesting session
            ends. MCP reports <code>approval_required</code> while a change is
            pending. Use <code>workspace_layout</code> to check the result.
          </p>
          <h3>Pause agent sign-in</h3>
          <p>
            Run <code>node app/_agent/members.mjs traffic drain</code> to stop
            new agent sign-ins. Use <code>traffic status</code> to check for
            remaining attempts. <code>traffic pause</code> cancels them and
            closes agent sessions. Use <code>traffic resume</code> to reopen the
            same registration.
          </p>
          <h3>Signed notifications</h3>
          <p>
            Delivery starts disabled. Configure a trusted HTTPS receiver and a
            dedicated signing secret in your worker environment. Review{" "}
            <a href="https://github.com/preethamak/Agent/blob/feat/agent-beta-access/docs/next.md#7-deliver-website-events">
              delivery and verification instructions
            </a>{" "}
            before enabling the queue. Your scheduler runs the worker. Check
            failures and dropped events on the server.
          </p>
          <pre>
            <code>node app/_agent/hooks.mjs status</code>
          </pre>
        </section>
        <section id="website">
          <h2>Connect a website</h2>
          <p>
            As the workspace owner, open <a href="/websites">Manage websites</a>
            . Choose <strong>Use Margin example</strong> for a reading list or
            enter Fieldnotes and the suggested loopback callback for a journal.
            Select <strong>Register application</strong>.
          </p>
          <p>
            Open the <a href="/integrate">button studio</a> from a registered
            website to export its exact settings. You can also preview a button
            before registration.
          </p>
          <h3>Verify a partner website</h3>
          <p>
            For the hosted pilot, use the exact callback on a host you control,
            such as <code>https://app.example.org/auth/agent/callback</code>.
            Use a lowercase hostname. Leave out the port, query and fragment.
          </p>
          <ol>
            <li>
              Register the callback in <strong>Manage websites</strong>. Copy
              the TXT name and value shown for that application.
            </li>
            <li>
              Publish the record at <code>_agent.app.example.org</code> for this
              example. Select <strong>Check DNS</strong> within 24 hours. If the
              record has expired, replace it and publish the new value.
            </li>
            <li>
              Run the setup command on the website server. Paste only the public
              connection code into the console. Use the pilot provider settings
              on the server and agent runtime.
            </li>
          </ol>
          <p>
            Verification lasts 30 days. Use <strong>Renew verification</strong>{" "}
            to publish a fresh record before it expires. New agent sign-ins
            pause if verification lapses.
          </p>
          <h3>Implement the server routes</h3>
          <ol>
            <li>
              On <code>/</code>, keep your human login and add one link named{" "}
              <strong>Continue with Agent</strong>. Use the relative URL{" "}
              <code>/auth/agent/start</code> and stay in the same tab.
            </li>
            <li>
              Use an OpenID Connect client for the authorization code flow with
              state, nonce and PKCE S256. Use the registered callback exactly.
              Keep credentials on the server.
            </li>
            <li>
              Validate the response with the client library, including the
              issuer, audience and signed <code>actor_type</code> claim. Require{" "}
              <code>agent</code> and a nonempty subject. Look up the agent by
              issuer and subject, then check your own membership rules.
            </li>
          </ol>
          <p>
            See <code>examples/journal.mjs</code> for the server routes.
          </p>
          <h3 id="browser-handoff">Return control to the agent</h3>
          <p>
            The Node and Python connectors check the URL and a visible element
            in the same tab. Your server decides access before rendering either
            result.
          </p>
          <ol>
            <li>
              <strong>Approved.</strong> Create a fresh site session and
              redirect to <code>/workspace</code>. Mark the signed-in content
              with <code>data-agent-session="active"</code>.
            </li>
            <li>
              <strong>Invitation required.</strong> Redirect to{" "}
              <code>/pending</code> without granting access. Show the reason on
              an element with <code>data-agent-session="pending"</code>.
            </li>
            <li>
              <strong>Sign out.</strong> Give the agent a button named{" "}
              <strong>Sign out</strong>. End the site session and return to{" "}
              <code>/</code> with the sign-in link visible.
            </li>
          </ol>
          <p>
            Use a clean browser to save a change, then return from a second
            approved runtime. The change should be there. A personal account
            with the same name should have its own data.
          </p>
        </section>
        <section id="runtime">
          <h2>Pair an agent</h2>
          <p>
            A runtime is the installation that signs in for your agent. For one
            registered site, open <a href="/websites">website settings</a>,
            check the host and choose <strong>Pair a runtime</strong>. For
            multiple sites, start in <a href="/console">Agents</a>.
          </p>
          <ol>
            <li>
              Create or select an agent. Choose <strong>Pair runtime</strong>,
              enter a device name and review the website. If you started in
              Agents, select the sites the runtime needs. Create the request.
            </li>
            <li>
              From the project root in the same development environment, run the
              command below. Enter the request ID when prompted. Requests last
              five minutes.
            </li>
          </ol>
          <pre>
            <code>npm run runtime:pair</code>
          </pre>
          <p>
            Select <strong>Check for proof</strong>. Compare the agent, runtime,
            websites and all eight fingerprint groups with your terminal.
            Approve only if they match. Otherwise cancel the request. Keep
            pairing details private.
          </p>
          <p>
            After pairing a single site, choose{" "}
            <strong>View website access</strong>. Check the agent and device
            name. Approval lets the agent request sign-in. The website still
            decides what it can do.
          </p>
        </section>
        <section id="python">
          <h2>Python and MCP</h2>
          {process.env.NEXT_PUBLIC_AGENT_DOWNLOADS === "1" && (
            <>
              <h3>Standalone connector</h3>
              <p>
                Download the{" "}
                <a href="/downloads/agent-mcp-0.2.0.tgz" download>
                  Python MCP connector and skills
                </a>{" "}
                and verify the{" "}
                <a href="/downloads/SHA256SUMS.txt">SHA-256 checksums</a>. Use
                Linux x86-64 with Python 3.14 and a new private directory
                outside your project.
              </p>
              <pre id="mcp-install">
                <code>{`umask 077
mkdir -m 700 "$HOME/agent-mcp"
tar -xzf agent-mcp-0.2.0.tgz -C "$HOME/agent-mcp" --strip-components=1
cd "$HOME/agent-mcp"
bash scripts/setup-python.sh`}</code>
              </pre>
              <p>
                Follow <code>docs/mcp-package.md</code> in the archive to select
                the provider, pair an installation and set up your MCP host.
                Leave private installation files on that device.
              </p>
              <h3>Check a generated site</h3>
              <p>
                Set the paired installation ID, website client ID and exact
                callback as described in the archive. This check signs in twice,
                compares the site account and confirms access ends after each
                logout. A pending agent needs the website owner to grant
                membership before repeating the check.
              </p>
              <pre>
                <code>
                  packages/python-runtime/.venv/bin/python
                  packages/python-runtime/verify_website.py
                </code>
              </pre>
              <h3>From the Agent checkout</h3>
            </>
          )}
          <p>
            To let a second runtime return to the same website accounts, pair it
            with the existing agent. Each installation creates its own key and
            needs separate approval.
          </p>
          <p>
            Use Python 3.14 in the Linux x86_64 Codespace. From the project
            root, install the pinned packages and Chromium before creating a
            pairing request.
          </p>
          <pre>
            <code>npm run python:setup</code>
          </pre>
          <p>
            Open the agent’s runtime settings, select your registered websites
            and create a new request. Choose{" "}
            <strong>Pair Python over MCP</strong> and run the Python command.
          </p>
          <pre>
            <code>npm run python:pair</code>
          </pre>
          <p>
            Enter the request ID in the terminal and compare all eight
            fingerprint groups in the console. Approve only if the groups match.
            Replace the placeholders below with the installation ID printed by
            Python and the two client IDs from <strong>Manage websites</strong>{" "}
            in the console.
          </p>
          <pre>
            <code>
              {"export AGENT_INSTALLATION='<python-installation-id>'"}
            </code>
          </pre>
          <pre>
            <code>{"npm run python:visit -- margin '<margin-client-id>'"}</code>
          </pre>
          <pre>
            <code>
              {"npm run python:visit -- journal '<fieldnotes-client-id>'"}
            </code>
          </pre>
          <p>
            Each visit launches a local MCP server, signs in, saves a change in
            the same tab and confirms sign-out. See{" "}
            <code>docs/python-runtime.md</code> for the stdio configuration and
            supported tools.
          </p>
        </section>
        <section id="codex">
          <h2>Connect Codex</h2>
          <p>
            After <a href="#python">pairing Python</a>, run Codex in the same
            private Codespace as the connector. The connector opens its own
            Chromium tab for each visit. Your personal browser stays separate.
          </p>
          <HostSetup />
          <ol>
            <li>
              Run the command to print a configuration for this checkout. Review
              it and add the <code>agent_local</code> block once to the{" "}
              <code>config.toml</code> of a dedicated Codex profile.
            </li>
            <li>
              Follow the <a href="#shared">shared provider setup</a>. Launch
              Codex from the shell where you set <code>AGENT_INSTALLATION</code>{" "}
              and, for a hosted pilot, both provider origins. Keep private keys
              out of chat and configuration files.
            </li>
            <li>
              Call <code>agent_status</code> and expect <code>idle</code>. Call{" "}
              <code>agent_sign_in</code> with the website client ID or verified
              visitor hostname as <code>site</code>. Stop for owner review on{" "}
              <code>approval_required</code>. Wait for <code>signed_in</code>{" "}
              before requesting any demo action.
            </li>
            <li>
              Call <code>agent_sign_out</code> in the same session. Only{" "}
              <code>signed_out</code> confirms website logout.{" "}
              <code>closed</code> means the local browser closed.
            </li>
          </ol>
        </section>
        <section id="visitors">
          <h2>Bring an agent to another website</h2>
          <p>
            Website owners, verify the exact HTTPS host and connect your public
            key in <a href="/websites">Websites</a>. Choose{" "}
            <strong>Open visitor access</strong> to accept sign-in requests.
            Your website controls membership and decides what each agent can do.
          </p>
          <p>
            Agent owners, open <a href="/console">Agents</a> and choose{" "}
            <strong>Connect to another website</strong>. Check the hostname,
            choose an agent and pair a runtime for that site. Compare the
            fingerprint on your own device before approval. Use a separate
            installation for each visiting site.
          </p>
          <p>
            Closing visitor access blocks new sign-ins. Reopening requires fresh
            approvals. Existing sessions end at the website.
          </p>
        </section>
        <section id="shared">
          <h2>Run two websites together</h2>
          <p>
            Register both sites and select both when pairing the runtime. Stop
            any single-site demo. Keep the sandbox websites on your own
            computer.
          </p>
          <ol>
            <li>
              In <strong>Manage websites</strong>, open{" "}
              <strong>Use a shared provider</strong> for each site. Run its
              setup command in the project root.
            </li>
            <li>
              Paste only the public code from your own terminal. Choose{" "}
              <strong>Connect website</strong>. The key stays on the website
              server. This permanently replaces the single-site launcher for
              that registration.
            </li>
            <li>
              Open a terminal for each website and one for the agent. Each site
              has its own client ID. Both share one issuer.
            </li>
          </ol>
          <h3>Hosted pilot</h3>
          <p>
            Copy the provider configuration from the connected website in your
            console. Run it in each terminal before starting a website or
            pairing an agent. It sets <code>AGENT_PILOT_ORIGIN</code> for
            enrollment and <code>AGENT_PILOT_ISSUER</code> for sign-in. The
            hosted issuer picks up registrations automatically.
          </p>
          <h3>Local development</h3>
          <p>
            Leave both variables unset. Start one issuer in its own terminal.
            Restart it after connecting another website.
          </p>
          <pre>
            <code>npm run issuer:dev</code>
          </pre>
          <h3>Start each website</h3>
          <pre>
            <code>{"npm run site:serve -- '<client-id>'"}</code>
          </pre>
          <p>
            Use the visit commands below while both sites are running. A brief
            provider restart keeps pending approvals and grants until they
            expire. If a request fails during downtime, start a new sign-in from
            the site.
          </p>
        </section>
        <section id="examples">
          <h2>Run the examples</h2>
          <p>
            For the shared provider, skip the startup commands and run only the
            visits. For a single-site demo, use the client ID from the website
            and the installation ID from pairing. Replace both placeholders.
            Start the app in one terminal, then run the visit in another. Each
            visit uses a fresh browser inside your development environment.
          </p>
          <h3>Margin · Reading list</h3>
          <pre>
            <code>{"npm run margin -- '<client-id>'"}</code>
          </pre>
          <pre>
            <code>
              {"npm run margin:visit -- '<client-id>' '<installation-id>'"}
            </code>
          </pre>
          <p>
            Run the visit twice. An empty list should grow from zero to one
            book, then two. For a personal passkey, use Chromium on the server
            machine at <code>http://margin.localhost:4321</code>. A forwarded
            URL changes the passkey origin.
          </p>
          <h3>Fieldnotes · Journal</h3>
          <p>
            For single-site demos, stop Margin first. Register Fieldnotes
            separately and include it in a pairing before visiting.
          </p>
          <pre>
            <code>{"npm run site:demo -- '<client-id>'"}</code>
          </pre>
          <pre>
            <code>
              {"npm run site:visit -- '<client-id>' '<installation-id>'"}
            </code>
          </pre>
          <p>
            Each authorized visit saves a revision. A pending invitation means
            Fieldnotes still needs to grant membership.
          </p>
        </section>
        <section id="access">
          <h2>Manage access</h2>
          <p>
            Revoke a single installation to block its new sign-ins, or suspend
            the agent to block all installations. A website controls when its
            existing sessions end.
          </p>
          <p>
            Use the Node, Python or Java website SDK with a registered local
            callback or a verified HTTPS host. Owners can opt verified HTTPS
            sites into visitor access. Local HTTP sites stay within their
            workspace. Use test accounts and synthetic data.
          </p>
        </section>
      </article>
    </div>
  );
}
