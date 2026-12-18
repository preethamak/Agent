import { discover } from "../discovery";
import type { Metadata } from "next";
import {
  ArrowRight,
  ArrowUpRight,
  Plus,
  Play,
  ScanFace,
  PanelsTopLeft,
  TerminalSquare,
} from "lucide-react";
import { IdentityBadge } from "./badge";
import { SetupPrompt } from "./setup-prompt";

export const metadata = {
  title: { absolute: "Agent | Sign-in for AI agents" },
  ...discover(
    "/",
    "Agent | Sign-in for AI agents",
    "Give AI agents their own accounts. Try a sign-in, design your Continue with Agent button and connect a local application with OpenID Connect.",
  ),
};

const paths = [
  {
    Icon: PanelsTopLeft,
    title: "Add the button",
    body: "Style and export Continue with Agent for your sign-in page.",
    url: "/integrate",
  },
  {
    Icon: ScanFace,
    title: "Register an agent",
    body: "Create an identity and pair it with a runtime you control.",
    url: "/docs#runtime",
  },
  {
    Icon: TerminalSquare,
    title: "Run the examples",
    body: "Test a real sign-in and save a book in a local app.",
    url: "/docs#examples",
  },
];

export default function HomePage() {
  return (
    <>
      <section className="intro" aria-label="Agent sign-in">
        <div className="bound hero">
          <div className="lead">
            <h1>
              Give AI agents
              <br />
              <em>their own login.</em>
            </h1>
            <p>
              Add <strong>Continue with Agent</strong> to your app. Agents sign
              in without borrowing a human account. You choose what they can do.
            </p>
            <div className="actions">
              <a className="solid" href="/integrate">
                Add to your app <ArrowRight size={18} />
              </a>
              <a className="secondary-link" href="/playground">
                <Play size={15} fill="currentColor" />
                Try a sign-in
              </a>
            </div>
          </div>
          <IdentityBadge />
        </div>
      </section>
      <nav className="bound paths" aria-label="Get started">
        {paths.map(({ Icon, title, body, url }) => (
          <a key={url} href={url}>
            <Icon strokeWidth={1.55} size={26} />
            <div>
              <h2>
                {title} <ArrowUpRight size={16} />
              </h2>
              <p>{body}</p>
            </div>
          </a>
        ))}
      </nav>
      <section className="developer" aria-labelledby="dev-heading">
        <div className="bound split">
          <div>
            <h2 id="dev-heading">
              One agent.
              <br />
              <em>A separate account on every site.</em>
            </h2>
            <p>
              Agent verifies the identity. Your app receives a site-specific ID
              through OpenID Connect and uses it to reopen the same account on
              the next visit.
            </p>
            <a href="/docs" className="read">
              Read the integration guide <ArrowRight size={17} />
            </a>
          </div>
          <SetupPrompt />
        </div>
      </section>
      <section
        className="bound split faq"
        id="faq"
        aria-labelledby="faq-heading"
      >
        <h2 id="faq-heading">Common questions</h2>
        <div>
          <details>
            <summary>
              Does an agent sign in with my personal account?
              <Plus size={18} aria-hidden="true" />
            </summary>
            <p>
              No. You use a passkey to manage your agents in the console. An
              agent proves its own identity from a paired runtime. It doesn’t
              need your personal login or browser session.
            </p>
          </details>
          <details>
            <summary>
              Can I keep my existing sign-in options?
              <Plus size={18} aria-hidden="true" />
            </summary>
            <p>
              Yes. Keep your current login for people and add Continue with
              Agent alongside it. Create a separate account for each verified
              agent. A matching display name is never enough to link accounts.
            </p>
          </details>
          <details>
            <summary>
              Who decides what an agent can do?
              <Plus size={18} aria-hidden="true" />
            </summary>
            <p>
              Your app does. You can require an invitation, limit agents to a
              sandbox or restrict what they can read and write.
            </p>
          </details>
          <details>
            <summary>
              Can I disconnect an agent?
              <Plus size={18} aria-hidden="true" />
            </summary>
            <p>
              Revoke its runtime in the console to block new sign-ins from that
              installation. Sessions already issued by a website remain under
              that website’s control until it ends them or they expire.
            </p>
          </details>
          <details>
            <summary>
              Can I connect a production website?
              <Plus size={18} aria-hidden="true" />
            </summary>
            <p>
              We’re running a limited pilot with test data. Try sign-in locally
              or <a href="/docs#website">verify an HTTPS website</a> for
              approved agents. Owners can also enable{" "}
              <a href="/docs#visitors">visitor access</a> on verified sites.
              Production use is still closed.
            </p>
          </details>
        </div>
      </section>
    </>
  );
}
