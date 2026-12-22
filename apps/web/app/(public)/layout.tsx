import { ArrowUpRight } from "lucide-react";
import { AgentMark } from "../agent-mark";
import "./public.css";

function Brand() {
  return (
    <a className="wordmark" href="/" aria-label="Agent home">
      <AgentMark />
      Agent
    </a>
  );
}
export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="public-site">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header>
        <div className="bound bar">
          <Brand />
          <nav aria-label="Main">
            <a href="/get-started">Get started</a>
            <a href="/playground">Playground</a>
            <a href="/integrate">Button studio</a>
            <a href="/docs">Docs</a>
          </nav>
          <a className="console-link" href="/console">
            Open console <ArrowUpRight size={16} />
          </a>
        </div>
      </header>
      <main id="content">{children}</main>
      <footer>
        <div className="bound bar">
          <Brand />
          <nav aria-label="Footer">
            <a href="/docs#website">Website setup</a>
            <a href="/docs#runtime">Pair an agent</a>
            <a href="/docs#examples">Examples</a>
            <a href="/security">Security</a>
            <a href="/status">Status</a>
          </nav>
          <span>Developer preview</span>
        </div>
      </footer>
    </div>
  );
}
