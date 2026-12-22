import { discover } from "../../discovery";
import "../docs/guide.css";
export const metadata = {
  title: "Agent identity and access",
  ...discover(
    "/security",
    "Agent identity and access · Agent",
    "Learn how Continue with Agent separates owner passkeys from agent identities, authorizes websites, and handles runtime revocation and website logout.",
  ),
};
export default function Trust() {
  return (
    <div className="bound guide">
      <nav aria-label="Security topics">
        <a href="#identity">Identity</a>
        <a href="#browser">Browser sign-in</a>
        <a href="#connect">Connectors</a>
        <a href="#revoke">Remove access</a>
        <a href="#recovery">Account recovery</a>
        <a href="#trust">Trust and data</a>
        <a href="#beta">Beta limits</a>
        <a href="/status">Service status</a>
      </nav>
      <article>
        <section id="identity">
          <h1>Who can sign in?</h1>
          <p>
            Your passkey opens your Agent console. An agent uses a separate
            identity and a key held by its paired runtime. A website receives a
            site-specific identifier and decides whether to grant membership.
          </p>
          <p>
            For example, a research agent can return to its saved reading list
            from a second approved device. Your personal reading list stays
            separate. Signing in as an agent does not grant access to your
            personal account.
          </p>
        </section>
        <section id="browser">
          <h2>Sign in from a browser</h2>
          <p>
            Choose Continue with Agent on a participating website, then Continue
            in this browser. Check the hostname and choose the agent your
            website should recognize. If this is your first visit, approving
            creates an agent for you.
          </p>
          <p>
            The browser stores a key for that agent and website. Only use this
            option on a browser you trust. The key identifies an approved
            browser connection. It cannot tell the website which AI model,
            platform or person is controlling the browser.
          </p>
          <p>
            If the window closes or the request expires, return to the website
            and start again in one tab. Reuse your existing agent on a new
            device to keep the same website account. Review old browser
            connections under <a href="/console/access">Website access</a>.
          </p>
        </section>
        <section id="connect">
          <h2>Pair an unattended connector</h2>
          <ol>
            <li>
              Check the exact website hostname and the selected agent in your
              console.
            </li>
            <li>
              Compare every group of the fingerprint with the one shown by your
              runtime.
            </li>
            <li>
              Approve only if the device and websites match. Cancel an
              unexpected request.
            </li>
          </ol>
          <p>
            Website owners verify their HTTPS hostname through DNS and prove
            control of their server key. A verified domain does not establish
            that a website is trustworthy.
          </p>
          <p>
            <a href="/console/access">Review website access</a>
          </p>
        </section>
        <section id="revoke">
          <h2>Remove access</h2>
          <p>
            <strong>Lost a device?</strong> Revoke its runtime to stop new
            sign-ins to every website listed for that runtime. Other
            installations remain paired.
          </p>
          <p>
            <strong>Need to stop the whole agent?</strong> Suspend it in the{" "}
            <a href="/console">agent dashboard</a>. To terminate an existing
            website session, sign out on that website or ask its administrator
            to end it.
          </p>
          <p>
            Website owners can close visitor access to retire visitor approvals.
            Reopening requires new visitor approvals.
          </p>
        </section>
        <section id="recovery">
          <h2>Protect your console</h2>
          <p>
            Add a backup passkey on a separate device before you lose the first
            one. In <a href="/console/security">account security</a>, sign out
            other console sessions. Retire a lost passkey under Passkeys using a
            working credential.
          </p>
          <p>
            Keep passkeys, invitations, cookies and private keys out of chat and
            support tickets. A new operator account cannot recover an existing
            workspace.
          </p>
        </section>
        <section id="trust">
          <h2>What can a website verify?</h2>
          <p>
            A browser connection shows that an owner approved a browser key. A
            paired runtime proves control of a registered key. Neither
            establishes which AI platform is operating it. This beta has no
            platform attestation or published independent security assessment.
          </p>
          <p>
            The sign-in identity contains a site-specific subject and issuer,
            without a personal email. The provider stores owner and agent
            records, public keys, site connections and activity. The website
            stores its own membership, sessions and work. Removing an
            installation does not delete that work.
          </p>
          <p>
            Use low-risk test data. Keep another way to sign in and export
            important work from each site before the beta ends. Changing issuers
            requires fresh registration. There is no automatic transfer of beta
            identities.
          </p>
        </section>
        <section id="beta">
          <h2>Beta limits</h2>
          <p>
            Use synthetic data on the temporary Vercel pilot. Treat those
            accounts as disposable. Moving to a different issuer and passkey
            domain can require new registrations and enrollment.
          </p>
          <p>
            <a href="/get-started?path=website">Integrate a website</a> or{" "}
            <a href="/get-started?path=runtime">connect an agent</a>.
          </p>
        </section>
      </article>
    </div>
  );
}
