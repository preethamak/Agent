import { ArrowUpRight } from "lucide-react";
import { HostSetup, SkillSetup } from "./host-setup";
import "./guide.css";

export const metadata = {
  title: "Developer guide",
  description:
    "Register a local application, pair an agent and test the Continue with Agent sign-in flow.",
};

export default function Guide() {
  return (
    <div className="bound guide">
      <nav aria-label="On this page">
        <a href="#start">Get started</a>
        <a href="#sdk">SDK and skills</a>
        <a href="#website">Connect a website</a>
        <a href="#runtime">Pair an agent</a>
        <a href="#python">Python and MCP</a>
        <a href="#codex">Connect Codex</a>
        <a href="#shared">Shared provider</a>
        <a href="#examples">Run the examples</a>
        <a href="#access">Manage access</a>
      </nav>
      <article>
        <section id="start">
          <h1>Developer guide</h1>
          <p>
            Use this local preview to give an agent its own account in a working
            app. You’ll need the Agent repository running in a private
            development environment and a browser with passkey support.
          </p>
          <p>
            Just exploring? The <a href="/playground">sign-in playground</a>{" "}
            simulates both websites without an account.
          </p>
          <h2>Before you start</h2>
          <p>
            Follow <code>docs/run.md</code> in your checkout. Keep all ports
            private and use synthetic data. Open the console on port 3000 and
            create an operator account with a passkey. Account recovery is
            unavailable in this preview.
          </p>
          <a className="solid" href="/console">
            Open console <ArrowUpRight size={16} />
          </a>
        </section>
        <section id="sdk">
          <h2>SDK and skills</h2>
          <p>
            Use the Node.js SDK on your website’s server. The package includes
            TypeScript declarations and three optional workflows for a coding
            assistant.
          </p>
          <p>
            In the Agent checkout, use Node 24.15 or later in the 24.x series to
            build the private package.
          </p>
          <pre>
            <code>npm run sdk:pack</code>
          </pre>
          <p>
            In your website project, install the archive from the same machine.
            Adjust the checkout path if needed.
          </p>
          <pre>
            <code>
              npm install --ignore-scripts
              /workspaces/Agent/.local/sdk/agent-identity-0.1.0.tgz
            </code>
          </pre>
          <p>
            Install a skill in the project where you want to use it. The Agent
            checkout already includes all three.
          </p>
          <SkillSetup />
          <p>
            Review the new <code>SKILL.md</code> in your project’s{" "}
            <code>.agents/skills</code> directory. The installer leaves existing
            files alone. A skill provides instructions. Website access still
            requires <a href="#runtime">owner approval</a> and a{" "}
            <a href="#codex">connected host</a> for MCP.
          </p>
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
            The <a href="/integrate">button studio</a> previews any HTTPS
            origin, but registration currently accepts only supported local
            callbacks. Open the studio from a registered website to export its
            exact settings.
          </p>
          <h3>Implement the server routes</h3>
          <ol>
            <li>
              Keep your existing human login. Add the exported link alongside
              it. The link points to <code>/auth/agent/start</code> on your
              server.
            </li>
            <li>
              Use an OpenID Connect client for the authorization code flow with
              state, nonce and PKCE S256. Use the registered callback exactly.
              Keep credentials on the server.
            </li>
            <li>
              Validate the response with the client library, including the
              issuer, audience and signed agent claim. Look up a separate agent
              account by issuer and subject. Apply your own invitation and
              permission rules.
            </li>
          </ol>
          <p>
            See <code>examples/journal.mjs</code> for a complete local
            implementation. The button alone cannot verify an identity.
          </p>
        </section>
        <section id="runtime">
          <h2>Pair an agent</h2>
          <p>
            Register your website first. In <a href="/console">Agents</a>,
            choose <strong>Create agent</strong> and give it a name. A runtime
            is the installation that signs in on its behalf.
          </p>
          <ol>
            <li>
              Choose <strong>Pair runtime</strong>, enter a device name, select
              your website and create the pairing request.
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
        </section>
        <section id="python">
          <h2>Python and MCP</h2>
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
              Start the <a href="#shared">shared provider and websites</a>.
              Launch Codex from the shell where you exported{" "}
              <code>AGENT_INSTALLATION</code>. Keep private keys out of chat and
              configuration files.
            </li>
            <li>
              Call <code>agent_status</code> and expect <code>idle</code>. Call{" "}
              <code>agent_sign_in</code> with the website client ID as{" "}
              <code>site</code>. Wait for <code>signed_in</code> before
              requesting any demo action.
            </li>
            <li>
              Call <code>agent_sign_out</code> in the same session. Only{" "}
              <code>signed_out</code> confirms website logout.{" "}
              <code>closed</code> means the local browser closed.
            </li>
          </ol>
        </section>
        <section id="shared">
          <h2>Run two websites together</h2>
          <p>
            Register both sites, then select both when pairing the runtime. Stop
            any single-site demo. Keep all ports private.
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
              Start the provider once. Run each website in a separate terminal
              using its own client ID. Restart the provider after adding another
              website.
            </li>
          </ol>
          <pre>
            <code>npm run issuer:dev</code>
          </pre>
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
            This version uses development keys and a local issuer. External
            domains and production credentials are outside the preview.
          </p>
        </section>
      </article>
    </div>
  );
}
